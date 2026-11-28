import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import call, patch


smoke = runpy.run_path(str(Path(__file__).with_name("smoke-macos-desktop.py")))
ready = smoke["ready"]


class DistributionPolicyTests(unittest.TestCase):
    def test_smoke_uses_only_bundle_signature(self):
        app = Path("/fixture/JindiDrama.app")
        with tempfile.TemporaryFile() as output, patch("subprocess.run") as run:
            smoke["verify_archive_signature"](app, False, output)
            run.assert_called_once_with(
                ["codesign", "--verify", "--deep", "--strict", app],
                check=True, timeout=60, stdout=output, stderr=subprocess.STDOUT,
            )

    @staticmethod
    def signed_display(architecture):
        return ["codesign", "--display", "--verbose=4", "--architecture", architecture]

    def test_release_rejects_missing_slice_security_fields(self):
        app = Path("/fixture/JindiDrama.app")
        accepted = b"CodeDirectory v=20500 flags=0x10000(runtime)\nTimestamp=27 Jan 2024 at 10:52:13\n"
        for invalid, message in (
            (accepted.replace(b"0x10000(runtime)", b"0x0(none)"), "Hardened Runtime.*x86_64"),
            (accepted.replace(b"Timestamp=", b"Signed Time="), "secure timestamp.*x86_64"),
        ):
            with self.subTest(message=message), tempfile.TemporaryFile() as output, patch(
                "subprocess.run",
            ) as run, patch("builtins.print") as announce:
                def check(command, **kwargs):
                    display = command[:2] == ["codesign", "--display"]
                    content = invalid if "x86_64" in command else accepted
                    return subprocess.CompletedProcess(command, 0, stdout=content if display else None)

                run.side_effect = check
                with self.assertRaisesRegex(RuntimeError, message):
                    smoke["verify_archive_signature"](app, True, output)
                self.assertEqual([entry.args[0][:-1] for entry in run.call_args_list[1:]], [
                    self.signed_display("arm64"), self.signed_display("x86_64"),
                ])
                announce.assert_called_once_with(
                    "Archived arm64 signature passed Hardened Runtime and secure timestamp checks", flush=True,
                )

    def test_release_requires_ticket_and_system_distribution_policy(self):
        app = Path("/fixture/JindiDrama.app")
        for modern, policy in (
            (True, ["/usr/bin/syspolicy_check", "distribution", app]),
            (False, ["/usr/sbin/spctl", "--assess", "--type", "execute", "--verbose=2", app]),
        ):
            for failed in (["xcrun", "stapler", "validate", app], policy):
                with self.subTest(modern=modern, failed=failed), tempfile.TemporaryFile() as output, patch(
                    "pathlib.Path.is_file", return_value=modern,
                ), patch("subprocess.run") as run, patch("builtins.print") as announce:
                    def check(command, **kwargs):
                        if command == failed:
                            raise subprocess.CalledProcessError(1, command)
                        display = b"CodeDirectory flags=0x10000(runtime)\nTimestamp=secure\n"
                        return subprocess.CompletedProcess(command, 0, stdout=display)

                    run.side_effect = check
                    with self.assertRaises(subprocess.CalledProcessError):
                        smoke["verify_archive_signature"](app, True, output)
                    verify, arm, intel, staple, *rest = [entry.args[0] for entry in run.call_args_list]
                    self.assertEqual(verify[:4], ["codesign", "--verify", "--deep", "--strict"])
                    self.assertIn("certificate leaf[field.1.2.840.113635.100.6.1.13] exists", verify[4])
                    self.assertEqual(verify[-1], app)
                    self.assertEqual(arm, [*self.signed_display("arm64"), app])
                    self.assertEqual(intel, [*self.signed_display("x86_64"), app])
                    self.assertEqual(staple, ["xcrun", "stapler", "validate", app])
                    self.assertEqual(rest, [policy] if failed == policy else [])
                    self.assertEqual(announce.call_args_list, [
                        call(f"Archived {architecture} signature passed Hardened Runtime and secure timestamp checks",
                             flush=True)
                        for architecture in ("arm64", "x86_64")
                    ])


class ReadyMarkerTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.profile = Path(directory.name)
        self.marker = self.profile / "logs" / "sessions" / "run-fixture.session"
        self.marker.parent.mkdir(parents=True)

    def write_marker(self, stage=b"R", **metadata):
        self.marker.write_bytes(stage + json.dumps(
            {"version": "v1.2.3", "os": "darwin", "arch": "arm64", **metadata}
        ).encode())

    def test_waits_for_ready(self):
        self.assertFalse(ready(self.profile, "v1.2.3", "arm64"))
        self.write_marker(b"S")
        self.assertFalse(ready(self.profile, "v1.2.3", "arm64"))
        self.write_marker()
        self.assertTrue(ready(self.profile, "v1.2.3", "arm64"))

    def test_rejects_mismatched_runtime(self):
        for metadata in ({"os": "windows"}, {"arch": "amd64"}, {"version": "v1.2.2"}):
            with self.subTest(metadata=metadata):
                self.write_marker(**metadata)
                with self.assertRaisesRegex(RuntimeError, "Running app reported"):
                    ready(self.profile, "v1.2.3", "arm64")
        self.write_marker(arch="amd64")
        self.assertTrue(ready(self.profile, "v1.2.3", "amd64"))

    def test_rejects_oversize_and_truncated_version(self):
        self.write_marker(unexpected="x" * 512)
        with self.assertRaisesRegex(RuntimeError, "size limit"):
            ready(self.profile, "v1.2.3", "arm64")
        version = "v1.2.3+" + "x" * 121
        self.write_marker(version=version)
        self.assertTrue(ready(self.profile, version, "arm64"))
        version += "x"
        self.write_marker(version=version[:125] + "...")
        with self.assertRaisesRegex(ValueError, "marker limit"):
            ready(self.profile, version, "arm64")


class DatabaseProbeTests(unittest.TestCase):
    def test_captures_probe_failure_for_smoke_diagnostics(self):
        with tempfile.TemporaryDirectory() as directory:
            profile = Path(directory)
            probe = profile / "database-probe"
            command = [probe, "verify-db", profile / "jindi.db"]
            with (profile / "native-output.log").open("wb") as output:
                with patch("subprocess.run", side_effect=subprocess.CalledProcessError(1, command)) as run:
                    with self.assertRaises(subprocess.CalledProcessError):
                        smoke["verify_database"](profile, probe, output)
                    run.assert_called_once_with(command, check=True, timeout=30,
                                                stdout=output, stderr=subprocess.STDOUT)


class LaunchEnvironmentTests(unittest.TestCase):
    def test_ignores_operator_sources_without_changing_parent_environment(self):
        inherited = {
            "JINDIDRAMA_CMS_URL": "https://cms.example.test/?key=fixture",
            "JINDIDRAMA_LICENSED_MEDIA_DIR": "/fixture/media",
            "JINDIDRAMA_DATA_DIR": "/fixture/profile",
        }
        with tempfile.TemporaryDirectory() as directory:
            profile = Path(directory)
            with patch.dict(os.environ, inherited), patch(
                "subprocess.Popen", side_effect=RuntimeError("stop before startup")
            ) as launch:
                with self.assertRaisesRegex(RuntimeError, "stop before startup"):
                    smoke["run_app"](
                        profile / "JindiDrama", "window-probe", "db-probe", profile,
                        profile / "output.log", 5, "v1.2.3", "arm64",
                    )
                child = launch.call_args.kwargs["env"]
                self.assertNotIn("JINDIDRAMA_CMS_URL", child)
                self.assertNotIn("JINDIDRAMA_LICENSED_MEDIA_DIR", child)
                self.assertEqual(child["JINDIDRAMA_DATA_DIR"], str(profile))
                self.assertEqual({key: os.environ[key] for key in inherited}, inherited)
