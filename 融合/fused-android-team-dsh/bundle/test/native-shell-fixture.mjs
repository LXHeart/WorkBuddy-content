// Codex supplies Git configuration as COUNT/KEY_n/VALUE_n environment tuples.
// DSH's credential scrub removes KEY_n but retains COUNT, creating invalid Git
// configuration when this Host is embedded inside the test runner. Preserve
// those exact inherited values through its documented ordinary-env channel;
// never clear the configuration, print its values or alter the installed Host.
export function nativeTestShell(shell) {
  const gitConfig=Object.fromEntries(Object.entries(process.env).filter(([key])=>/^GIT_CONFIG_(?:COUNT|KEY_\d+|VALUE_\d+)$/.test(key)));
  return {
    resolve:request=>shell.resolve({...request,env:{...gitConfig,...request.env}}),
    execute:spec=>shell.execute(spec),
  };
}
