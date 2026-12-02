const {workspace} = require('./workspace-context.cjs');

const providerUsage = new Map();
const providerActive = new Map();
let totalProviderActive = 0;
let providerHour = -1;
let providerRequests = 0;

function busy(message) { return Object.assign(Error(message), {status:429}); }

async function withProviderLimit(call) {
  const account = workspace()?.accountId;
  if (!account) return call();
  const hour = Math.floor(Date.now() / 3600000);
  if (hour !== providerHour) {
    providerHour = hour;
    providerRequests = 0;
    providerUsage.clear();
  }
  if (providerRequests >= 240 || (providerUsage.get(account) || 0) >= 60) {
    throw busy('The AI usage limit for this hour has been reached.');
  }
  const active = providerActive.get(account) || 0;
  if (totalProviderActive >= 4 || active >= 2) throw busy('The model is busy. Try again after the current requests finish.');
  providerRequests++;
  providerUsage.set(account, (providerUsage.get(account) || 0) + 1);
  providerActive.set(account, active + 1);
  totalProviderActive++;
  try { return await call(); }
  finally {
    totalProviderActive--;
    const count = providerActive.get(account) - 1;
    if (count) providerActive.set(account, count);
    else providerActive.delete(account);
  }
}

const queued = [];
let running = false;
const accounts = new Set();

async function withProofLimit(check) {
  const account = workspace()?.accountId;
  if (!account) return check(Infinity);
  if (accounts.has(account) || queued.length >= 8) throw busy('The proof queue is full or this account already has a check queued.');
  accounts.add(account);
  let ownsSlot = false;
  try {
    if (running) await new Promise((resolve, reject) => {
      const resume = () => { clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => {
        queued.splice(queued.indexOf(resume), 1);
        reject(busy('The proof check waited too long in the queue. Try again shortly.'));
      }, 90000);
      queued.push(resume);
    });
    running = ownsSlot = true;
    return await check(Date.now() + 10 * 60 * 1000);
  } finally {
    accounts.delete(account);
    if (ownsSlot) {
      const next = queued.shift();
      if (next) next();
      else running = false;
    }
  }
}

module.exports = {withProviderLimit, withProofLimit};
