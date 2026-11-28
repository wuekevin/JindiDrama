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
} finally {
    Remove-Item Env:WINDOWS_CERT_PFX, Env:WINDOWS_CERT_PASSWORD -ErrorAction SilentlyContinue
    if ($null -ne $bytes) {
        [Array]::Clear($bytes, 0, $bytes.Length)
    }
    foreach ($certificate in $certificates) {
        $certificate.Dispose()
    }
}
