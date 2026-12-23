import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSONStore, digest, requireThat, safePath } from '../lib/store.mjs';
import { ReleaseManager, baselineUpgradeBlockers } from '../lib/release.mjs';
import { loadBaseline } from '../roles/baseline.mjs';

function records(workspace) {
  workspace = fs.realpathSync(workspace);
  const location = name => safePath(workspace, `.dsh/android-team/${name}/state.json`, { allowRoot: false });
  const read = name => fs.existsSync(location(name)) ? JSON.parse(fs.readFileSync(location(name), 'utf8')) : null;
  const controller = read('controller'), evolution = read('evolution'), validation = read('validation');
  requireThat(controller && evolution?.validationPolicy && Object.keys(evolution.active ?? {}).length, 'UPGRADE_UNINITIALIZED', 'Existing initialized project required');
  return { workspace, location, controller, evolution, validation };
}
export function planBaselineUpgrade(workspace, version = undefined, options = {}) {
  const baseline = loadBaseline(version, options), state = records(workspace);
  const plan = { schemaVersion: 1, workspace: state.workspace, baselineVersion: baseline.version, manifestHash: baseline.manifestHash, expectedActive: state.evolution.active,
    expectedPolicyHash: state.evolution.validationPolicy.hash, expectedSetupHash: digest(state.controller.projectSetup ?? null),
    blockers: baselineUpgradeBlockers(state.controller, state.evolution, state.validation ?? {}),
    roleCount: baseline.catalog.roles.length, validationLevel: 'baseline_only' };
  return { ...plan, planHash: digest(plan) };
}
export function applyBaselineUpgrade(plan, actorId, options = {}) {
  const { planHash, ...unsigned } = plan;
  requireThat(planHash === digest(unsigned), 'UPGRADE_PLAN', 'Upgrade plan changed');
  const current = planBaselineUpgrade(plan.workspace, plan.baselineVersion, options);
  requireThat(current.manifestHash === plan.manifestHash && digest(current.expectedActive) === digest(plan.expectedActive), 'ACTIVE_CAS', 'Project releases or baseline changed since preview');
  requireThat(current.expectedPolicyHash === plan.expectedPolicyHash && current.expectedSetupHash === plan.expectedSetupHash, 'UPGRADE_SETUP_CAS', 'Project setup changed since preview');
  requireThat(!current.blockers.length, 'BASELINE_UPGRADE_BLOCKED', 'Project checkpoint has blockers', { blockers: current.blockers });
  const state = records(plan.workspace), baseline = loadBaseline(plan.baselineVersion, options);
  const manager = new ReleaseManager({ stateDir: path.dirname(state.location('evolution')), validationPolicy: state.evolution.validationPolicy.policy });
  return manager.upgradeBaseline({ actorId, baselineVersion: baseline.version, manifestHash: baseline.manifestHash, expectedActive: plan.expectedActive, expectedPolicyHash: plan.expectedPolicyHash, expectedSetupHash: plan.expectedSetupHash, packages: Object.values(baseline.rolePackages) }, {
    controllerStore: new JSONStore({ stateDir: path.dirname(state.location('controller')) }),
    validationStore: state.validation ? new JSONStore({ stateDir: path.dirname(state.location('validation')) }) : undefined
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [operation, target, ...args] = process.argv.slice(2);
    if (operation === 'plan' && target && args.length <= 1) console.log(JSON.stringify(planBaselineUpgrade(target, args[0] ?? 'v0003'), null, 2));
    else if (operation === 'apply' && target && args.length === 1) console.log(JSON.stringify(applyBaselineUpgrade(JSON.parse(fs.readFileSync(target, 'utf8')), args[0]), null, 2));
    else throw new Error('Usage: upgrade-baseline.mjs plan WORKSPACE [v0001|v0002|v0003] > plan.json; upgrade-baseline.mjs apply plan.json ACTOR_ID');
  } catch (error) { console.error(JSON.stringify({ error: error.code ?? 'UPGRADE_FAILED', message: error.message, detail: error.detail })); process.exitCode = 1; }
}
