import { importMission } from '../../src/core/importer';
import { DeploymentManager } from '../../src/core/deployment';
const [target,workspace,count] = process.argv.slice(2);
const snapshot = await importMission(target);
let installed = 0;
const manager = new DeploymentManager(workspace,target,{ assertStopped: async () => {},stop: async () => {},start: async () => {} },() => { if (++installed===Number(count)) process.exit(77); });
await manager.deploy(snapshot,{ id: 's',name: 'Set',snapshot: snapshot.report.snapshot,rules: [{ id: 'r',priority: 1,selector: {},changes: { nominal: 20,min: 0 } }] },'crash-cycle');
