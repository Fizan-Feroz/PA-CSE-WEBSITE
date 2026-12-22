import buildPc from './pc.js';
import buildCpu from './cpu.js';
import buildHdd from './hdd.js';
import buildKeyboard from './keyboard.js';
import buildPrinter from './printer.js';

export const SCENES = { pc: buildPc, cpu: buildCpu, hdd: buildHdd, keyboard: buildKeyboard, printer: buildPrinter };
