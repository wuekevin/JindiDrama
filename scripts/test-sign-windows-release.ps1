#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
$root = Join-Path ([IO.Path]::GetTempPath()) ('jindi-sign-fixture-' + [Guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($root)
$file = Join-Path $root '示例 应用.exe'
$mockTool = Join-Path $root 'fake-signtool.ps1'
$sign = Join-Path $PSScriptRoot 'sign-windows-release.ps1'
$thumbprint = 'A' * 40
$env:JD_SIGN_THUMBPRINT = $thumbprint
$env:JD_SIGNTOOL = $mockTool
$env:JD_SIGN_MACHINE_STORE = $null
$env:JD_TEST_SIGN_LOG = Join-Path $root 'calls.ndjson'
[IO.File]::WriteAllText($file, 'unsigned')
@'
[IO.File]::AppendAllText($env:JD_TEST_SIGN_LOG, (ConvertTo-Json -InputObject $args -Compress) + [Environment]::NewLine)
if ($args[0] -eq 'verify' -and $env:JD_TEST_VERIFY_STATUS) { exit [int]$env:JD_TEST_VERIFY_STATUS }
if ($args[0] -eq 'sign') { [IO.File]::AppendAllText($args[-1], ' signed') }
exit 0
'@ | Set-Content -LiteralPath $mockTool -Encoding utf8

function Get-AuthenticodeSignature([string]$LiteralPath) {
    [pscustomobject]@{
        Status = 'Valid'
        SignatureType = if ($env:JD_TEST_CATALOG_SIGNER) { 'Catalog' } else { 'Authenticode' }
        SignerCertificate = @{ Thumbprint = if ($env:JD_TEST_WRONG_SIGNER) { 'B' * 40 } else { $thumbprint } }
        TimeStamperCertificate = if (-not $env:JD_TEST_NO_TIMESTAMP) { @{ Thumbprint = 'C' * 40 } }
    }
}

function Assert-SigningFailure([scriptblock]$Operation, [string]$Message) {
    $errorMessage = $null
    try { & $Operation } catch { $errorMessage = $_.Exception.Message }
    if ($errorMessage -notlike "*$Message*") { throw "Expected failure '$Message', received '$errorMessage'" }
}

function Test-PfxPreflight([string]$Encoding, [string]$Password, [string]$ExpectedError) {
    $env:WINDOWS_CERT_PFX = $Encoding
    $env:WINDOWS_CERT_PASSWORD = $Password
    $validate = Join-Path $PSScriptRoot 'validate-windows-release-pfx.ps1'
    $failure = ''
    $output = @()
    try { & $validate *>&1 | ForEach-Object { $output += $_ } } catch { $failure = $_.Exception.Message }
    if ($failure -cne $ExpectedError -or $output.Count) { throw 'Unexpected PFX preflight output or failure' }
    if ((Test-Path Env:WINDOWS_CERT_PFX) -or (Test-Path Env:WINDOWS_CERT_PASSWORD)) {
        throw 'PFX preflight retained credentials'
    }
}

function ConvertTo-FixturePfx([System.Security.Cryptography.X509Certificates.X509Certificate2[]]$Certificates, [string]$Password) {
    $collection = [System.Security.Cryptography.X509Certificates.X509Certificate2Collection]::new()
    $collection.AddRange($Certificates)
    return [Convert]::ToBase64String($collection.Export(
        [System.Security.Cryptography.X509Certificates.X509ContentType]::Pfx, $Password))
}

try {
    Test-PfxPreflight '' 'fixture-password' 'Windows signing requires WINDOWS_CERT_PFX and WINDOWS_CERT_PASSWORD'
    Test-PfxPreflight 'AA==' 'fixture-password' 'Unable to open Windows signing PFX with the configured password'
    & $sign $file
    $calls = @(Get-Content -LiteralPath $env:JD_TEST_SIGN_LOG)
    $signArgs = ConvertFrom-Json -InputObject $calls[0] -NoEnumerate
    $verifyArgs = ConvertFrom-Json -InputObject $calls[1] -NoEnumerate
    if ($signArgs[0] -cne 'sign' -or $signArgs[3] -cne '/sha1' -or
        $signArgs[4] -cne $thumbprint -or $signArgs[-1] -cne $file -or
        '/p' -in $signArgs -or '/f' -in $signArgs -or '/sm' -in $signArgs -or
        ($verifyArgs -join ' ') -cne "verify /pa /all /tw $file") {
        throw 'The generated SignTool arguments differ from the certificate-store signing contract'
    }
    $env:JD_SIGN_MACHINE_STORE = '1'
    & $sign $file
    $calls = @(Get-Content -LiteralPath $env:JD_TEST_SIGN_LOG)
    if ('/sm' -notin (ConvertFrom-Json -InputObject $calls[2] -NoEnumerate)) { throw 'Missing machine store selection' }

    $env:JD_TEST_WRONG_SIGNER = '1'
    Assert-SigningFailure { & $sign $file -VerifyOnly } 'Unexpected signer or missing timestamp'
    $env:JD_TEST_WRONG_SIGNER = $null
    $env:JD_TEST_NO_TIMESTAMP = '1'
    Assert-SigningFailure { & $sign $file -VerifyOnly } 'Unexpected signer or missing timestamp'
    $env:JD_TEST_NO_TIMESTAMP = $null
    $env:JD_TEST_CATALOG_SIGNER = '1'
    Assert-SigningFailure { & $sign $file -VerifyOnly } 'Unexpected signer or missing timestamp'
    $env:JD_TEST_CATALOG_SIGNER = $null
    $env:JD_TEST_VERIFY_STATUS = '2'
    Assert-SigningFailure { & $sign $file -VerifyOnly } 'Signature or timestamp verification failed'
    $env:JD_TEST_VERIFY_STATUS = $null

    $expectedDigest = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
    & $sign $file -VerifyOnly -ExpectedSHA256 ($expectedDigest.ToLowerInvariant())
    $beforeMismatch = Get-Content -LiteralPath $env:JD_TEST_SIGN_LOG -Raw
    [IO.File]::AppendAllText($file, ' modified')
    Assert-SigningFailure { & $sign $file -VerifyOnly -ExpectedSHA256 $expectedDigest } 'SHA-256 mismatch'
    Assert-SigningFailure { & $sign $file -ExpectedSHA256 $expectedDigest } 'only be used during verification'
    if ((Get-Content -LiteralPath $env:JD_TEST_SIGN_LOG -Raw) -cne $beforeMismatch) {
        throw 'A file with an unexpected digest reached SignTool'
    }

    if ($IsWindows) {
        $rsa = [System.Security.Cryptography.RSA]::Create(2048)
        try {
            $request = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
                'CN=Jindi signing fixture', $rsa, [System.Security.Cryptography.HashAlgorithmName]::SHA256,
                [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
            $now = [DateTimeOffset]::UtcNow
            $certificate = $request.CreateSelfSigned($now.AddMinutes(-5), $now.AddDays(1))
            try {
                $types = [System.Security.Cryptography.X509Certificates.X509ContentType]
                $password = 'fixture-password'
                $pfx = [Convert]::ToBase64String($certificate.Export($types::Pfx, $password))
                Test-PfxPreflight $pfx 'wrong-password' 'Unable to open Windows signing PFX with the configured password'
                Test-PfxPreflight $pfx $password ''
                $publicCertificate = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($certificate.Export($types::Cert))
                try {
                    $withoutKey = [Convert]::ToBase64String($publicCertificate.Export($types::Pfx, $password))
                    Test-PfxPreflight $withoutKey $password 'The Windows signing PFX must contain exactly one certificate with a private key'
                } finally {
                    $publicCertificate.Dispose()
                }

                $validityError = 'The Windows signing certificate is outside its validity period'
                $endEntityError = 'The Windows signing certificate must be an end-entity certificate'
                $usageCases = @(
                    @{ From = -5; Until = 60; Eku = '1.3.6.1.5.5.7.3.3'; Usage = 'DigitalSignature'; Error = '' },
                    @{ From = -60; Until = -5; Error = $validityError },
                    @{ From = 5; Until = 60; Error = $validityError },
                    @{ From = -5; Until = 60; Eku = '1.3.6.1.5.5.7.3.1'; Error = 'The Windows signing certificate does not allow code signing' },
                    @{ From = -5; Until = 60; Usage = 'KeyEncipherment'; Error = 'The Windows signing certificate does not allow digital signatures' },
                    @{ From = -5; Until = 60; CA = $true; Error = $endEntityError },
                    @{ From = -5; Until = 60; LegacyConstraints = '300403020780'; Error = $endEntityError },
                    @{ From = -5; Until = 60; LegacyConstraints = '300403020640'; Error = '' }
                )
                foreach ($case in $usageCases) {
                    $request.CertificateExtensions.Clear()
                    if ($case.Eku) {
                        $oids = [System.Security.Cryptography.OidCollection]::new()
                        $null = $oids.Add([System.Security.Cryptography.Oid]::new($case.Eku))
                        $request.CertificateExtensions.Add(
                            [System.Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($oids, $true))
                    }
                    if ($case.Usage) {
                        $request.CertificateExtensions.Add(
                            [System.Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new(
                                [System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]$case.Usage, $true))
                    }
                    if ($case.CA) {
                        $request.CertificateExtensions.Add(
                            [System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true, $false, 0, $true))
                    }
                    if ($case.LegacyConstraints) {
                        $request.CertificateExtensions.Add(
                            [System.Security.Cryptography.X509Certificates.X509Extension]::new(
                                '2.5.29.10', [Convert]::FromHexString($case.LegacyConstraints), $true))
                    }
                    $usageCertificate = $request.CreateSelfSigned($now.AddMinutes($case.From), $now.AddMinutes($case.Until))
                    try {
                        Test-PfxPreflight (ConvertTo-FixturePfx @($usageCertificate) $password) $password $case.Error
                    } finally {
                        $usageCertificate.Dispose()
                    }
                }
                $request.CertificateExtensions.Clear()

                $issuerKey = [System.Security.Cryptography.RSA]::Create(2048)
                try {
                    $issuerRequest = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
                        'CN=Jindi fixture issuer', $issuerKey, [System.Security.Cryptography.HashAlgorithmName]::SHA256,
                        [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
                    $issuerRequest.CertificateExtensions.Add(
                        [System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true, $false, 0, $true))
                    $issuer = $issuerRequest.CreateSelfSigned($now.AddDays(-1), $now.AddDays(2))
                    $leaf = $null
                    $leafWithKey = $null
                    $issuerPublic = $null
                    try {
                        $errorText = 'The Windows signing PFX must contain exactly one certificate with a private key'
                        Test-PfxPreflight (ConvertTo-FixturePfx @($certificate, $issuer) $password) $password $errorText
                        $leaf = $request.Create($issuer, $now.AddMinutes(-5), $now.AddDays(1), [byte[]]@(1))
                        $leafWithKey = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::CopyWithPrivateKey($leaf, $rsa)
                        $issuerPublic = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($issuer.Export($types::Cert))
                        Test-PfxPreflight (ConvertTo-FixturePfx @($leafWithKey, $issuerPublic) $password) $password ''
                    } finally {
                        foreach ($item in @($issuerPublic, $leafWithKey, $leaf, $issuer)) {
                            if ($item) { $item.Dispose() }
                        }
                    }
                } finally {
                    $issuerKey.Dispose()
                }
            } finally {
                $certificate.Dispose()
            }
        } finally {
            $rsa.Dispose()
        }

        $buildRoot = Join-Path $root 'source'
        $original = Join-Path $buildRoot 'build/bin/JindiDrama.exe'
        $null = [IO.Directory]::CreateDirectory((Split-Path $original -Parent))
        $null = [IO.Directory]::CreateDirectory((Join-Path $buildRoot 'build/windows/installer'))
        [IO.File]::WriteAllText($original, 'unsigned')
        $capturedUninstaller = Join-Path $root 'signed-hook-uninstaller.exe'
        function makensis {
            if ($env:JD_TEST_FAIL_NSIS) { $global:LASTEXITCODE = 2; return }
            $cwd = (Get-Location).Path
            $uninstaller = Join-Path $cwd 'uninstall.exe'
            [IO.File]::WriteAllText($uninstaller, 'mock uninstaller')
            if (-not $env:JD_TEST_SKIP_NSIS_HOOK) {
                & (Join-Path $cwd '../../../scripts/sign-windows-release.ps1') $uninstaller -Uninstaller
                [IO.File]::Copy($uninstaller, $capturedUninstaller, $true)
            }
            [IO.File]::WriteAllText((Join-Path $cwd '../../bin/JindiDrama-amd64-installer.exe'), 'mock installer')
            $global:LASTEXITCODE = 0
        }
        $package = Join-Path $PSScriptRoot 'sign-windows-package.ps1'
        $published = Join-Path $root 'signed'
        $uninstallerDigest = ''
        $env:JD_TEST_FAIL_NSIS = '1'
        Assert-SigningFailure {
            & $package -SigningThumbprint $thumbprint -SignTool $mockTool -BuildRoot $buildRoot -OutputDirectory $published
        } 'NSIS signed installer rebuild failed'
        if (Test-Path -LiteralPath $published) { throw 'Signing failure exposed partial output' }
        $env:JD_TEST_FAIL_NSIS = $null
        $env:JD_TEST_SKIP_NSIS_HOOK = '1'
        Assert-SigningFailure {
            & $package -SigningThumbprint $thumbprint -SignTool $mockTool -BuildRoot $buildRoot -OutputDirectory $published
        } 'NSIS did not run the verified uninstaller signing hook'
        if (Test-Path -LiteralPath $published) { throw 'A missing uninstall hook exposed partial output' }
        $env:JD_TEST_SKIP_NSIS_HOOK = $null
        & $package -SigningThumbprint $thumbprint -SignTool $mockTool -BuildRoot $buildRoot -OutputDirectory $published `
            -VerifiedUninstallerSHA256 ([ref]$uninstallerDigest)
        if ($uninstallerDigest -cne (Get-FileHash -LiteralPath $capturedUninstaller -Algorithm SHA256).Hash) {
            throw 'Package signing did not return the digest from the verified hook'
        }
        if ((Get-ChildItem -LiteralPath $published -File).Count -ne 2 -or
            [IO.File]::ReadAllText((Join-Path $published 'JindiDrama.exe')) -cne 'unsigned signed' -or
            [IO.File]::ReadAllText($original) -cne 'unsigned') {
            throw 'Package staging did not protect both outputs'
        }
    }
    Write-Host 'Windows store signing command and verification fixtures passed'
} finally {
    Remove-Item -LiteralPath $root -Recurse -Force
}
