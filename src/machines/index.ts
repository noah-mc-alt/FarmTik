export { DEFAULT_MACHINE_CONFIG, type MachineConfig, type MachineIntent, type MachinePeer, type MachineSeed, type MachineState, type MachineStepContext, type MachineStepResult } from './types';
export { distance, planRoute, setRouteTo, advanceRoute, isAt } from './route';
export { consumeFuel, refuelStep, needsRefuel, isFull } from './fuel';
export { isYielding } from './traffic';
export { stepMachine } from './machineFsm';
