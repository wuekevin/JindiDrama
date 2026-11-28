#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
$certificates = [System.Security.Cryptography.X509Certificates.X509Certificate2Collection]::new()
$bytes = $null
try {
    if (-not $env:WINDOWS_CERT_PFX -or -not $env:WINDOWS_CERT_PASSWORD) {
        throw 'Windows signing requires WINDOWS_CERT_PFX and WINDOWS_CERT_PASSWORD'
    }
    try {
        $bytes = [Convert]::FromBase64String($env:WINDOWS_CERT_PFX)
        $contentType = [System.Security.Cryptography.X509Certificates.X509Certificate2]::GetCertContentType($bytes)
        if ($contentType -ne [System.Security.Cryptography.X509Certificates.X509ContentType]::Pkcs12) {
            throw 'Expected a PKCS#12 certificate'
        }
        $certificates.Import($bytes, $env:WINDOWS_CERT_PASSWORD,
            [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet)
    } catch {
        throw 'Unable to open Windows signing PFX with the configured password'
    }
    $signers = @($certificates | Where-Object HasPrivateKey)
    if ($signers.Count -ne 1) {
        throw 'The Windows signing PFX must contain exactly one certificate with a private key'
    }
    $signer = $signers[0]
    $now = [DateTime]::UtcNow
    if ($now -lt $signer.NotBefore.ToUniversalTime() -or $now -gt $signer.NotAfter.ToUniversalTime()) {
        throw 'The Windows signing certificate is outside its validity period'
    }

    $basicConstraints = $signer.Extensions['2.5.29.19']
    if ($basicConstraints) {
        $constraints = [System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new(
            $basicConstraints, $basicConstraints.Critical)
        if ($constraints.CertificateAuthority) {
            throw 'The Windows signing certificate must be an end-entity certificate'
        }
    }
    $legacyConstraints = $signer.Extensions['2.5.29.10']
    if ($legacyConstraints) {
        try {
            # The legacy sequence starts with the Windows SubjectType bit string.
            $encoded = [ReadOnlyMemory[byte]]::new($legacyConstraints.RawData)
            $reader = [System.Formats.Asn1.AsnReader]::new($encoded, [System.Formats.Asn1.AsnEncodingRules]::DER)
            $unusedBits = 0
            $subjectType = $reader.ReadSequence().ReadBitString([ref]$unusedBits)
            $reader.ThrowIfNotEmpty()
        } catch {
            throw 'The Windows signing certificate has invalid basic constraints'
        }
        # The high two bits identify CA (0x80) and end entity (0x40), respectively.
        if (-not $subjectType.Length -or ($subjectType[0] -band 0xC0) -ne 0x40) {
            throw 'The Windows signing certificate must be an end-entity certificate'
        }
    }
    $extendedKeyUsage = $signer.Extensions['2.5.29.37']
    if ($extendedKeyUsage) {
        $purposes = [System.Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new(
            $extendedKeyUsage, $extendedKeyUsage.Critical)
        if ('1.3.6.1.5.5.7.3.3' -notin $purposes.EnhancedKeyUsages.Value) {
            throw 'The Windows signing certificate does not allow code signing'
        }
    }
    $keyUsage = $signer.Extensions['2.5.29.15']
    if ($keyUsage) {
        $usages = [System.Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new(
            $keyUsage, $keyUsage.Critical)
        if (-not $usages.KeyUsages.HasFlag([System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::DigitalSignature)) {
            throw 'The Windows signing certificate does not allow digital signatures'
        }
    }
} finally {
    Remove-Item Env:WINDOWS_CERT_PFX, Env:WINDOWS_CERT_PASSWORD -ErrorAction SilentlyContinue
    if ($null -ne $bytes) {
        [Array]::Clear($bytes, 0, $bytes.Length)
    }
    foreach ($certificate in $certificates) {
        $certificate.Dispose()
    }
}
