import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AreaFlags } from '../src/core/areaflags';
function raster(columns: number, rows: number, width: number, height: number, usageBits: number, usages: Buffer, valueBits: number, values: Buffer) {
  const head = Buffer.alloc(20); [columns,rows,width,height,usageBits].forEach((value,i) => head.writeUInt32LE(value,i * 4));
  const next = Buffer.alloc(4); next.writeUInt32LE(valueBits);
  return Buffer.concat([head,usages,next,values]);
}
test('packed 4-bit rectangular raster: south origin, edges, world dimensions and image flip', () => {
  const area = new AreaFlags(raster(2,2,12000,8000,4,Buffer.from([0x21,0x84]),4,Buffer.from([0x10,0x32])),['Town','Farm','Medic'],['A','B']);
  assert.deepEqual(area.sample(0,0)?.usage,['Town']);
  assert.deepEqual(area.sample(6000,0)?.usage,['Farm']);
  assert.deepEqual(area.sample(5999,4000)?.usage,['Medic']);
  assert.equal(area.sample(11999,7999)?.unknownUsage,8);
  assert.equal(area.sample(12000,0),null); assert.equal(area.sample(-1,0),null); assert.equal(area.sample(0,8000),null); assert.equal(area.sample(NaN,0),null);
  assert.equal(area.sample(0,0)?.usageByte,20); assert.equal(area.sample(0,0)?.valueByte,26);
  assert.deepEqual(area.preview('usage',0,2).data,[0,0,1,0]);
});
test('32-bit mask retains high unknown bit unsigned and separate value layer', () => {
  const data = Buffer.alloc(8); data.writeUInt32LE(0x80000001,0); data.writeUInt32LE(2,4);
  const area = new AreaFlags(raster(2,1,900,300,32,data,8,Buffer.from([1,4])),['Town'],['Tier1']);
  assert.equal(area.sample(100,50)?.usageMask,0x80000001);
  assert.equal(area.sample(100,50)?.unknownUsage,0x80000000);
  assert.equal(area.sample(450,0)?.valueMask,4);
});
test('invalid headers, truncated layers and unsupported mask widths are rejected', () => {
  assert.throws(() => new AreaFlags(Buffer.alloc(10)));
  assert.throws(() => new AreaFlags(raster(2,2,100,100,3,Buffer.alloc(2),4,Buffer.alloc(2))));
  const valid = raster(2,2,100,100,4,Buffer.alloc(2),4,Buffer.alloc(2));
  assert.throws(() => new AreaFlags(valid.subarray(0,-1)));
  assert.throws(() => new AreaFlags(valid,['a','b','c','d','e']));
});
