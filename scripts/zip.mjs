import * as zlib from 'node:zlib';

// Node 20 has deflate but no built-in ZIP writer. These downloads are
// regular files in a flat directory, below the classic ZIP size limit.
function crc32(data) {
  if (zlib.crc32) return zlib.crc32(data);
  const table = Uint32Array.from({ length: 256 }, (_,n) => {
    for (let i=0;i<8;i++) n = n&1 ? 0xedb88320^(n>>>1) : n>>>1;
    return n;
  });
  let crc = -1;
  for (const b of data) crc = table[(crc^b)&255]^(crc>>>8);
  return (crc^-1)>>>0;
}

export function zip(entries) {
  const local = [], directory = [];
  let offset = 0;
  for (const [filename,content] of entries) {
    if (!/^[\w -]+\.[a-z]+$/.test(filename)) throw new Error('Invalid ZIP entry');
    const name = Buffer.from(filename);
    const compressed = zlib.deflateRawSync(content,{level:9});
    // Both headers use the same fixed DOS timestamp (1980-01-01) and
    // file metadata so the build is reproducible and has no host paths.
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20,0);
    fields.writeUInt16LE(8,4);
    fields.writeUInt16LE(33,8);
    fields.writeUInt32LE(crc32(content),10);
    fields.writeUInt32LE(compressed.length,14);
    fields.writeUInt32LE(content.length,18);
    fields.writeUInt16LE(name.length,22);
    const header = Buffer.concat([Buffer.from([80,75,3,4]),fields,name]);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50,0);
    central.writeUInt16LE(20,4);
    fields.copy(central,6);
    central.writeUInt32LE(offset,42);
    local.push(header,compressed);
    directory.push(central,name);
    offset += header.length+compressed.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);
  end.writeUInt16LE(entries.size,8);
  end.writeUInt16LE(entries.size,10);
  end.writeUInt32LE(index.length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,index,end]);
}
