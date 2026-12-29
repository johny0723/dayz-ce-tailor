import type { AreaCell, AreaMetadata } from './model';
export class AreaFlags {
  readonly metadata: AreaMetadata;
  private readonly usageOffset = 20;
  private readonly valueOffset: number;
  constructor(private readonly bytes: Buffer, usageNames: string[] = [], valueNames: string[] = []) {
    if (bytes.length < 24) throw new Error('Nagłówek areaflags jest ucięty.');
    const [columns, rows, worldWidth, worldHeight, usageBits] = Array.from({ length: 5 }, (_, i) => bytes.readUInt32LE(i * 4));
    if (![columns, rows, worldWidth, worldHeight].every(n => n > 0) || columns * rows > 268435456) throw new Error('Nieprawidłowe wymiary areaflags.');
    const validBits = (bits: number) => [1, 2, 4, 8, 16, 32].includes(bits);
    if (!validBits(usageBits)) throw new Error(`Nieobsługiwana maska usage: ${usageBits}.`);
    const valueHeader = 20 + Math.ceil(columns * rows * usageBits / 8);
    if (valueHeader + 4 > bytes.length) throw new Error('Warstwa usage jest ucięta.');
    const valueBits = bytes.readUInt32LE(valueHeader);
    if (!validBits(valueBits)) throw new Error(`Nieobsługiwana maska value: ${valueBits}.`);
    this.valueOffset = valueHeader + 4;
    if (bytes.length !== this.valueOffset + Math.ceil(columns * rows * valueBits / 8)) throw new Error('Długość areaflags nie odpowiada wymiarom i maskom.');
    if (usageNames.length > usageBits || valueNames.length > valueBits) throw new Error('Słownik flag przekracza szerokość maski.');
    this.metadata = { columns, rows, worldWidth, worldHeight, usageBits, valueBits, usageNames, valueNames, format: 'community-le-v1', verifiedInEngine: false };
  }
  private read(index: number, bits: number, offset: number): number {
    const byte = offset + Math.floor(index * bits / 8);
    if (bits === 32) return this.bytes.readUInt32LE(byte);
    if (bits === 16) return this.bytes.readUInt16LE(byte);
    return (this.bytes[byte] >>> ((index * bits) % 8)) & ((1 << bits) - 1);
  }
  sample(x: number, z: number): AreaCell | null {
    const m = this.metadata;
    if (![x,z].every(Number.isFinite) || x < 0 || z < 0 || x >= m.worldWidth || z >= m.worldHeight) return null;
    const column = Math.floor(x / m.worldWidth * m.columns);
    const row = Math.floor(z / m.worldHeight * m.rows);
    const index = row * m.columns + column;
    const usageMask = this.read(index, m.usageBits, this.usageOffset);
    const valueMask = this.read(index, m.valueBits, this.valueOffset);
    const names = (mask: number, dictionary: string[]) => dictionary.filter((_, n) => (mask & 2 ** n) !== 0);
    const unknown = (mask: number, count: number) => count >= 32 ? 0 : (mask & ~((2 ** count) - 1)) >>> 0;
    return { column, row, usage: names(usageMask, m.usageNames), value: names(valueMask, m.valueNames), usageMask, valueMask, unknownUsage: unknown(usageMask, m.usageNames.length), unknownValue: unknown(valueMask, m.valueNames.length), usageByte: this.usageOffset + Math.floor(index * m.usageBits / 8), valueByte: this.valueOffset + Math.floor(index * m.valueBits / 8) };
  }
  preview(layer: 'usage' | 'value', bit: number, size = 256): { width: number; height: number; data: number[] } {
    const m = this.metadata;
    if (!Number.isInteger(bit) || bit < -1 || bit >= (layer === 'usage' ? m.usageBits : m.valueBits)) throw new Error('Nieprawidłowy bit warstwy.');
    const width = Math.min(size, m.columns), height = Math.min(size, m.rows);
    const data: number[] = [];
    // Sample at pixel centres; image row zero is north, source row zero is south.
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const cell = this.sample((x + .5) / width * m.worldWidth, (height - y - .5) / height * m.worldHeight)!;
      const mask = layer === 'usage' ? cell.usageMask : cell.valueMask;
      data.push(bit === -1 ? Number(mask !== 0) : Number((mask & 2 ** bit) !== 0));
    }
    return { width, height, data };
  }
}
