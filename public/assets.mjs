// The same court can come from the Node server, a plain static host or
// the self-contained download. Only the download has embedded assets.
function packed(name) {
  return document.getElementById('packed-'+name)?.textContent;
}

async function texture(name, type) {
  const image = new Image();
  const encoded = packed(name);
  image.src = encoded ? 'data:image/'+type+';base64,'+encoded : './'+name;
  await image.decode();
  return image;
}

async function get(name, signal) {
  const response = await fetch('./'+name, {signal});
  if (!response.ok) throw new Error('Missing court asset '+name);
  return response;
}

function decode(encoded) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
  const bytes = atob(encoded);
  const data = new Uint8Array(bytes.length);
  for (let i=0;i<bytes.length;i++) data[i] = bytes.charCodeAt(i);
  return data;
}

export async function unpack(bytes) {
  // A server with Content-Encoding: gzip has already decoded the mesh.
  if (bytes[0]!==0x1f || bytes[1]!==0x8b) {
    if (!bytes.byteOffset && bytes.byteLength===bytes.buffer.byteLength) return bytes.buffer;
    return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

async function mesh(signal) {
  const name = 'sunset.bin.gz';
  const encoded = packed(name);
  const bytes = encoded ? decode(encoded) : new Uint8Array(await (await get(name,signal)).arrayBuffer());
  return unpack(bytes);
}

async function manifest(signal) {
  const data = packed('rig.json');
  return data ? JSON.parse(data) : (await get('rig.json',signal)).json();
}

export function loadCourt(signal) {
  return Promise.all([mesh(signal), manifest(signal), texture('heads.jpg','jpeg'), texture('lettering.png','png')]);
}
