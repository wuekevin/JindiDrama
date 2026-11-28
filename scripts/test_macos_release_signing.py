import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


SCRIPT = Path(__file__).with_name("sign-macos-release.sh").resolve()
SUBMISSION_ID = "cd689e68-01e3-48ac-b961-09c5fdacebde"
CREDENTIALS = {
    "MACOS_CERT_P12": "Zml4dHVyZQ==",
    "MACOS_CERT_PASSWORD": "fixture",
    "MACOS_SIGN_IDENTITY": "Developer ID Application: Fixture",
    "APPLE_ID": "fixture@example.test",
    "APPLE_TEAM_ID": "TESTTEAM01",
    "APPLE_APP_PASSWORD": "fixture",
}
TOOL = """#!/usr/bin/env python3
import json
import os
from pathlib import Path
import subprocess
import sys
import time

name = Path(sys.argv[0]).name
args = sys.argv[1:]
if any(key in os.environ for key in json.loads(os.environ["RELEASE_CREDENTIAL_KEYS"])):
    sys.exit("A release credential reached an unrelated child process")
key = name + " " + args[0]
with open(os.environ["TOOL_LOG"], "a", encoding="utf-8") as log:
    log.write(json.dumps([key, args]) + "\\n")

if diagnostic := os.environ.get("NOTARY_STDERR"):
    print(diagnostic + " " + key, file=sys.stderr, flush=True)
    if key != "xcrun notarytool":
        print(diagnostic + " " + key, flush=True)

if key == "security create-keychain":
    Path(args[-1]).touch()
if key == "security import":
    p12 = Path(args[1])
    assert p12.read_bytes() == b"fixture"
    assert p12.stat().st_mode & 0o077 == 0
if key == "security delete-keychain":
    Path(args[-1]).unlink()
if key == "codesign --force":
    keychain = Path(args[args.index("--keychain") + 1])
    assert keychain.is_file()
    assert not (keychain.parent / "certificate.p12").exists()
    if "--timestamp=none" in args:
        assert Path(args[-1]) == keychain.parent / "signing-probe"
        assert Path(args[-1]).is_file()
if key == "xcrun notarytool":
    if args[1] == "history":
        print(os.environ.get("NOTARY_RESPONSE", '{"history":[]}'))
        if os.environ.get("PAUSE_NOTARY_HISTORY"):
            Path(os.environ["NOTARY_HISTORY_PID"]).write_text(str(os.getpid()))
            time.sleep(30)
    else:
        assert args[1] == "submit"
        assert Path(args[2]).is_file()
        assert "--wait" in args
        print(os.environ.get("NOTARY_RESPONSE", '{"status":"Accepted"}'))
if key == os.environ.get("CANCEL_TOOL"):
    if key == "security import":
        (Path(args[1]).parent / "release.keychain-db.interrupted").write_bytes(b"synthetic keychain state")
    os.kill(os.getppid(), int(os.environ["CANCEL_SIGNAL"]))
    time.sleep(30)
if key == os.environ.get("FAIL_TOOL"):
    sys.exit(19)
if key == "ditto -c":
    sys.exit(subprocess.run(["/usr/bin/ditto", *args], check=False).returncode)
"""


class MacOSReleaseSigningTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.app = self.root / "Test App.app"
        self.app.mkdir()
        (self.app / "fixture.txt").write_text("fixture")
        tools = self.root / "tools"
        tools.mkdir()
        fixture = tools / "tool"
        fixture.write_text(TOOL)
        fixture.chmod(0o700)
        for name in ("security", "codesign", "ditto", "xcrun"):
            (tools / name).symlink_to(fixture)
        self.temporary = self.root / "temporary"
        self.temporary.mkdir()
        self.log = self.root / "tools.log"
        self.env = dict(os.environ, PATH=f"{tools}:{os.environ['PATH']}",
                        RUNNER_TEMP=str(self.temporary) + os.sep, TOOL_LOG=str(self.log))

    def run_operation(self, operation, fail_tool="", cancel_tool="", cancel_signal=15,
                      expected_status=None, error_message=None, notary_response=None, team_id=None,
                      output_contains=(), output_excludes=(), notary_stderr=None, script=SCRIPT,
                      history_pid=None):
        self.log.unlink(missing_ok=True)
        prefix = "MACOS_" if operation == "sign" else "APPLE_"
        credentials = {key: value for key, value in CREDENTIALS.items()
                       if operation == "preflight" or key.startswith(prefix)}
        env = {key: value for key, value in self.env.items() if key not in CREDENTIALS}
        env.update(credentials, FAIL_TOOL=fail_tool, CANCEL_TOOL=cancel_tool, CANCEL_SIGNAL=str(cancel_signal),
                   RELEASE_CREDENTIAL_KEYS=json.dumps(list(CREDENTIALS)))
        if notary_response is not None:
            env["NOTARY_RESPONSE"] = notary_response
        if notary_stderr is not None:
            env["NOTARY_STDERR"] = notary_stderr
        if team_id is not None:
            env["APPLE_TEAM_ID"] = team_id
        if history_pid is not None:
            env.update(PAUSE_NOTARY_HISTORY="1", NOTARY_HISTORY_PID=str(history_pid))
        if operation in ("preflight", "notary-preflight"):
            command = ["bash", "-c", 'exec bash "$1" "$2"', "preflight-step", script, operation]
        else:
            command = ["bash", script, operation, self.app]
        result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=10)
        self.assertEqual(list(self.temporary.iterdir()), [])
        if expected_status is None:
            expected_status = 128 + cancel_signal if cancel_tool else 19 if fail_tool else 0
        self.assertEqual(result.returncode, expected_status, result.stderr)
        if error_message:
            self.assertIn(error_message, result.stderr)
        output = result.stdout + result.stderr
        for text in output_contains:
            self.assertIn(text, output)
        for text in output_excludes:
            self.assertNotIn(text, output)
        return [json.loads(line) for line in self.log.read_text().splitlines()] if self.log.exists() else []

    def test_signs_with_explicit_keychain_and_removes_credentials(self):
        calls = self.run_operation("sign")
        self.assertEqual([key for key, args in calls], [
            "security create-keychain", "security unlock-keychain", "security import",
            "security set-key-partition-list", "codesign --force", "codesign --verify",
            "security delete-keychain",
        ])
        args = calls[4][1]
        self.assertIn("--timestamp", args)
        self.assertEqual(args[args.index("--options") + 1], "runtime")

    def test_checks_signing_before_the_application_exists(self):
        calls = self.run_operation("preflight", notary_stderr="hidden diagnostic",
                                   output_excludes=("hidden diagnostic", "fixture"))
        self.assertEqual([key for key, args in calls], [
            "security create-keychain", "security unlock-keychain", "security import",
            "security set-key-partition-list", "codesign --force", "codesign --verify",
            "security delete-keychain",
        ])
        probe = calls[4][1]
        self.assertIn("--timestamp=none", probe)
        self.assertEqual(probe[probe.index("--sign") + 1], CREDENTIALS["MACOS_SIGN_IDENTITY"])
        policy = next(arg for arg in calls[5][1] if arg.startswith("-R="))
        notarize = self.run_operation("notarize")[0][1]
        self.assertIn(policy, notarize)
        self.assertEqual((self.app / "fixture.txt").read_text(), "fixture")

    def test_preflight_failures_redact_diagnostics_and_clean_up(self):
        for fail_tool, phase in (
                ("security import", "certificate import"),
                ("codesign --force", "probe signature"),
                ("codesign --verify", "Developer ID check")):
            with self.subTest(phase=phase):
                calls = self.run_operation("preflight", fail_tool=fail_tool, notary_stderr="hidden diagnostic",
                                           output_contains=(f"macOS signing preflight {phase} failed (exit 19)",),
                                           output_excludes=("hidden diagnostic", "fixture"))
                self.assertEqual([key for key, args in calls][-2:], [fail_tool, "security delete-keychain"])

    def test_preflight_cancellation_cleans_up(self):
        for cancel_tool in ("security import", "codesign --force"):
            with self.subTest(tool=cancel_tool):
                calls = self.run_operation("preflight", cancel_tool=cancel_tool)
                self.assertEqual([key for key, args in calls][-2:], [cancel_tool, "security delete-keychain"])

    def test_notary_preflight_queries_history_without_an_application(self):
        (self.app / "fixture.txt").unlink()
        self.app.rmdir()
        calls = self.run_operation("notary-preflight", output_excludes=('{"history":', "fixture"))
        self.assertEqual(calls, [["xcrun notarytool", [
            "notarytool", "history", "--apple-id", CREDENTIALS["APPLE_ID"],
            "--team-id", CREDENTIALS["APPLE_TEAM_ID"], "--password", CREDENTIALS["APPLE_APP_PASSWORD"],
            "--output-format", "json",
        ]]])

    def test_notary_preflight_aborts_on_failure_or_cancellation_without_leaking_output(self):
        for reason, kwargs, expected in (
            ("failure", {"fail_tool": "xcrun notarytool"}, ("credential check failed (exit 19)",)),
            ("cancellation", {"cancel_tool": "xcrun notarytool"}, ()),
        ):
            with self.subTest(reason=reason):
                calls = self.run_operation(
                    "notary-preflight", notary_response="private history",
                    notary_stderr="private account detail", output_contains=expected,
                    output_excludes=("private history", "private account detail", "fixture"), **kwargs,
                )
                self.assertEqual([key for key, args in calls], ["xcrun notarytool"])

    def test_cancellation_between_launch_and_recording_pid_stops_history(self):
        script = self.root / "launch-cancellation.sh"
        pid_path = self.root / "history.pid"
        launch = '  "$@" &\n  child=$!'
        source = SCRIPT.read_text()
        self.assertEqual(source.count(launch), 1)
        script.write_text(source.replace(launch, '  "$@" &\n'
                           '  while [[ ! -s $NOTARY_HISTORY_PID ]]; do sleep 0.01; done\n'
                           '  kill -TERM "$$"\n  child=$!'))
        try:
            self.run_operation("notary-preflight", expected_status=143, script=script, history_pid=pid_path)
            with self.assertRaises(ProcessLookupError):
                os.kill(int(pid_path.read_text()), 0)
        finally:
            if pid_path.exists():
                try:
                    os.kill(int(pid_path.read_text()), 9)
                except ProcessLookupError:
                    pass

    def test_signing_failure_still_deletes_temporary_keychain(self):
        calls = self.run_operation("sign", "security import")
        self.assertEqual([key for key, args in calls][-2:], [
            "security import", "security delete-keychain",
        ])

    def test_termination_removes_temporary_keychain(self):
        calls = self.run_operation("sign", cancel_tool="security import")
        self.assertEqual([key for key, args in calls][-2:], [
            "security import", "security delete-keychain",
        ])

    def test_notarizes_and_validates_before_leaving(self):
        calls = self.run_operation("notarize",
                                   notary_response=json.dumps({"id": SUBMISSION_ID, "status": "Accepted"}),
                                   output_contains=(SUBMISSION_ID,))
        self.assertEqual([args[:2] for key, args in calls], [
            ["--verify", "--deep"], ["-c", "-k"], ["notarytool", "submit"], ["stapler", "staple"],
            ["stapler", "validate"], ["--verify", "--deep"],
        ])
        requirement = next(arg for arg in calls[0][1] if arg.startswith("-R="))
        self.assertIn('certificate leaf[subject.OU] = "TESTTEAM01"', requirement)
        self.assertIn('certificate leaf[field.1.2.840.113635.100.6.1.13] exists', requirement)
        args = calls[2][1]
        self.assertEqual(args[args.index("--output-format") + 1], "json")

    def test_cancellation_interrupts_waiting_for_notary_service(self):
        calls = self.run_operation("notarize", cancel_tool="xcrun notarytool", cancel_signal=2)
        self.assertEqual([key for key, args in calls], ["codesign --verify", "ditto -c", "xcrun notarytool"])

    def test_notary_failure_cleans_archive_and_skips_staple(self):
        calls = self.run_operation(
            "notarize", "xcrun notarytool",
            notary_response=json.dumps({"id": SUBMISSION_ID, "status": "Accepted"}),
            output_contains=(SUBMISSION_ID, "notarytool exit 19"),
        )
        self.assertEqual([key for key, args in calls], ["codesign --verify", "ditto -c", "xcrun notarytool"])

    def test_notary_rejection_reports_valid_submission_id_even_on_command_failure(self):
        for fail_tool in ("", "xcrun notarytool"):
            with self.subTest(fail_tool=fail_tool):
                calls = self.run_operation(
                    "notarize", fail_tool=fail_tool, expected_status=19 if fail_tool else 1,
                    notary_response=json.dumps({"id": SUBMISSION_ID, "status": "Invalid", "message": "private service response"}),
                    output_contains=(SUBMISSION_ID, "Invalid"),
                    output_excludes=("private service response",),
                )
                self.assertEqual([key for key, args in calls], ["codesign --verify", "ditto -c", "xcrun notarytool"])

    def test_notary_does_not_log_raw_tool_output(self):
        diagnostic = "untrusted fixture diagnostic with account=example.test and temporary URL"
        for case, kwargs, allowed in (
            ("success", {}, (SUBMISSION_ID, "Apple accepted this notarization submission")),
            ("identity failure", {"fail_tool": "codesign --verify"}, ("Developer ID check failed (exit 19)",)),
            ("archive failure", {"fail_tool": "ditto -c"}, ("archive creation failed (exit 19)",)),
            ("submission failure", {"fail_tool": "xcrun notarytool"}, (SUBMISSION_ID, "notarytool exit 19")),
            ("stapling failure", {"fail_tool": "xcrun stapler"}, (SUBMISSION_ID, "ticket stapling failed (exit 19)")),
            ("cancellation", {"cancel_tool": "xcrun notarytool"}, ()),
        ):
            with self.subTest(case=case):
                self.run_operation(
                    "notarize", notary_response=json.dumps({"id": SUBMISSION_ID, "status": "Accepted"}),
                    notary_stderr=diagnostic, output_contains=allowed, output_excludes=(diagnostic,), **kwargs
                )

    def test_does_not_log_unrecognized_submission_id_or_status(self):
        for id_value, status_value, excluded in (
            ("unexpected\nresponse-id", "unexpected\nresponse-status", ("response-id", "response-status")),
            (SUBMISSION_ID + "\n", "Accepted\n", (SUBMISSION_ID, "Apple accepted")),
        ):
            with self.subTest(id_value=id_value, status_value=status_value):
                calls = self.run_operation(
                    "notarize", expected_status=1,
                    notary_response=json.dumps({"id": id_value, "status": status_value}),
                    output_excludes=excluded,
                )
                self.assertEqual([key for key, args in calls], ["codesign --verify", "ditto -c", "xcrun notarytool"])

    def test_does_not_submit_an_app_outside_the_expected_developer_team(self):
        calls = self.run_operation("notarize", "codesign --verify")
        self.assertEqual([key for key, args in calls], ["codesign --verify"])

    def test_rejects_malformed_team_id_before_using_tools(self):
        for operation in ("notary-preflight", "notarize"):
            with self.subTest(operation=operation):
                calls = self.run_operation(operation, team_id='BAD"TEAMID',
                                           expected_status=1, error_message="Invalid Apple Team ID")
                self.assertEqual(calls, [])

    def test_requires_accepted_status_even_when_notarytool_exits_successfully(self):
        for response in ('{"status":"Invalid"}', '{"status":"In Progress"}', '{"status":true}', '{}', 'truncated'):
            with self.subTest(response=response):
                calls = self.run_operation("notarize", notary_response=response, expected_status=1,
                                           error_message="Apple did not accept this notarization submission")
                self.assertEqual([key for key, args in calls], ["codesign --verify", "ditto -c", "xcrun notarytool"])


if __name__ == "__main__":
    unittest.main()
