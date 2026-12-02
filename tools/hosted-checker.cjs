const {execFile} = require('node:child_process');
const {realpathSync, statSync} = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const scripts = new Set(['check_canvas_module.py', 'check_argument.py', 'check_local_order.py']);

function hostedRocqPrefix() {
  const configured = process.env.AUTOVISA_HOSTED_ROCQ_PREFIX;
  if (process.platform !== 'linux' || !configured) return null;
  try {
    const prefix = realpathSync(configured);
    return prefix.startsWith('/opt/') && statSync(path.join(prefix, 'bin', 'rocq')).isFile() ? prefix : null;
  } catch {
    return null;
  }
}

function runHostedChecker(script, input, timeout) {
  const prefix = hostedRocqPrefix();
  if (!prefix || !scripts.has(script)) {
    throw Error('The server proof sandbox requires a Rocq switch installed under /opt.');
  }

  const options = [
    '--as=805306368', '--cpu=120', '--fsize=33554432', '--nofile=128', '--',
    '/usr/bin/bwrap', '--unshare-all', '--unshare-user', '--unshare-net', '--die-with-parent', '--new-session', '--clearenv', '--cap-drop', 'ALL',
    '--ro-bind', '/usr', '/usr', '--ro-bind-try', '/bin', '/bin', '--ro-bind-try', '/lib', '/lib',
    '--ro-bind-try', '/lib64', '/lib64', '--ro-bind-try', '/etc/ld.so.cache', '/etc/ld.so.cache',
    '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--dir', '/tmp/home', '--chdir', '/tmp',
    // opam's findlib configuration embeds the original switch prefix.
    '--ro-bind', prefix, prefix,
    '--ro-bind', path.join(root, 'configs', 'toolchain.json'), '/checker/configs/toolchain.json',
    '--ro-bind', path.join(__dirname, script), '/checker/tools/' + script,
    '--setenv', 'PATH', path.join(prefix, 'bin') + ':/usr/bin:/bin', '--setenv', 'OCAMLPATH', path.join(prefix, 'lib'),
    '--setenv', 'HOME', '/tmp/home', '--setenv', 'LC_ALL', 'C', '--setenv', 'AUTOVISA_ISOLATED_CHECKER', '1',
    '/usr/bin/python3', '/checker/tools/' + script
  ];
  return new Promise((resolve, reject) => {
    const child = execFile('/usr/bin/prlimit', options, {env:{PATH:'/usr/bin:/bin'}, timeout, maxBuffer:1024*1024}, (error, output) => {
      if (error) return reject(Error('The isolated Rocq checker failed. Check its toolchain and sandbox configuration.'));
      try { resolve(JSON.parse(output)); }
      catch { reject(Error('The isolated Rocq checker returned an invalid result.')); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(input));
  });
}

module.exports = {hostedRocqPrefix, runHostedChecker};
