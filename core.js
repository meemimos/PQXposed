// Offline address classification. No network.
const B58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(s){let n=0n;for(const ch of s){const i=B58.indexOf(ch);if(i<0)return null;n=n*58n+BigInt(i)}const out=[];while(n>0n){out.unshift(Number(n&255n));n>>=8n}let z=0;while(s[z]==='1'){z++}return new Uint8Array([...Array(z).fill(0),...out])}
const P=2n**255n-19n;
const md=(a)=>((a%P)+P)%P;
function pw(b,e){let r=1n;b=md(b);while(e>0n){if(e&1n)r=r*b%P;b=b*b%P;e>>=1n}return r}
const D=md(-121665n*pw(121666n,P-2n));const I=pw(2n,(P-1n)/4n);
function onCurve(bytes){if(bytes.length!==32)return false;let y=0n;for(let i=31;i>=0;i--)y=(y<<8n)|BigInt(bytes[i]);const sign=y>>255n;y&=(1n<<255n)-1n;if(y>=P)return false;const u=md(y*y-1n),v=md(D*y*y+1n);let x=md(u*pw(v,3n)*pw(u*pw(v,7n),(P-5n)/8n));const vx=md(v*x*x);if(vx===u){}else if(vx===md(-u)){x=md(x*I)}else return false;if(x===0n&&sign===1n)return false;return true}
const CS='qpzry9x8gf2tvdw0s3jn54khce6mua7l';
function bech(s){if(s!==s.toLowerCase()&&s!==s.toUpperCase())return null;s=s.toLowerCase();const p=s.lastIndexOf('1');if(p<1||s.length>90)return null;const hrp=s.slice(0,p),d=[];for(const c of s.slice(p+1)){const i=CS.indexOf(c);if(i<0)return null;d.push(i)}if(d.length<7)return null;const G=[0x3b6a57b2,0x26508e6d,0x1ea119fa,0x3d4233dd,0x2a1462b3];let chk=1;const v=[...[...hrp].map(c=>c.charCodeAt(0)>>5),0,...[...hrp].map(c=>c.charCodeAt(0)&31),...d];for(const x of v){const b=chk>>>25;chk=((chk&0x1ffffff)<<5)^x;for(let i=0;i<5;i++)if((b>>>i)&1)chk^=G[i]}const enc=chk===1?'bech32':chk===0x2bc830a3?'bech32m':null;if(!enc)return null;const data=d.slice(0,-6);const ver=data[0];let acc=0,bits=0;const prog=[];for(const x of data.slice(1)){acc=(acc<<5)|x;bits+=5;while(bits>=8){bits-=8;prog.push((acc>>bits)&255)}}
  // BIP-173/BIP-350 decoding rules: witness version 0-16, at most 4 zero padding bits, 2-40 byte programs,
  // v0 programs of 20 or 32 bytes, bech32 for v0 and bech32m for v1 and later.
  if(ver>16||bits>=5||(acc&((1<<bits)-1))!==0||prog.length<2||prog.length>40)return{hrp,enc,bad:true};
  if(ver===0&&enc!=='bech32')return{hrp,enc,bad:true};
  if(ver>0&&enc!=='bech32m')return{hrp,enc,bad:true};
  if(ver===0&&prog.length!==20&&prog.length!==32)return{hrp,enc,bad:true};
  return{hrp,ver,enc,len:prog.length}}
async function sha(b){return new Uint8Array(await crypto.subtle.digest('SHA-256',b))}
async function b58check(s){const b=b58(s);if(!b||b.length<5)return null;const body=b.slice(0,-4),h=await sha(await sha(body));for(let i=0;i<4;i++)if(h[i]!==b[b.length-4+i])return null;return body}
// Testnet and signet coins have no value and live on a different chain, so they are never looked up.
const testnet=()=>({err:'This is a Bitcoin testnet/signet address. PQXposed only checks mainnet addresses, so it was not looked up.',testnet:true});
async function classify(raw){
  const a=raw.trim();if(!a)return null;
  if(/^(0[23][0-9a-f]{64}|04[0-9a-f]{128})$/i.test(a))return{chain:'BTC',type:'Raw public key (P2PK)',st:'hot',why:'This is the public key itself. Coins paid to it as P2PK sit with the key in plain view, like Satoshi-era coinbase outputs.'};
  if(/^0x[0-9a-fA-F]{40}$/.test(a))return{chain:'ETH',type:'Externally owned account or contract',st:'cond',cond:'This address has sent at least one transaction',why:'Ethereum addresses are the last 20 bytes of a Keccak hash of the public key. The key stays hidden until the account signs its first transaction, then it can be recovered from that signature forever. Contracts have no key at all.'};
  if(/^(bc1|tb1)/i.test(a)){const r=bech(a);if(!r)return{err:'That looks like a Bitcoin bech32 address but the checksum is wrong.'};
    if(r.bad)return{err:'That looks like a Bitcoin bech32 address but it breaks the bech32 or bech32m encoding rules.'};
    if(r.hrp==='tb')return testnet();
    if(r.hrp!=='bc')return{err:'Unrecognised bech32 prefix.'};
    if(r.ver===1&&r.len===32)return{chain:'BTC',type:'Taproot (P2TR)',st:'hot',kind:'taproot',why:'A Taproot address contains a 32-byte tweaked public key directly. It is exposed from the moment it receives coins, spent or not.'};
    if(r.ver===0&&r.len===20&&r.enc==='bech32')return{chain:'BTC',type:'Native SegWit (P2WPKH)',st:'cond',cond:'This address has spent (sent) coins at least once',why:'The address is a hash of the key. Spending reveals the key in the witness, so any coins still at a reused address are exposed.'};
    if(r.ver===0&&r.len===32&&r.enc==='bech32')return{chain:'BTC',type:'SegWit script (P2WSH)',st:'cond',cond:'This address has spent coins at least once',why:'The address is a hash of a script, often a multisig. The first spend reveals the script and every public key in it.'};
    return{err:'Unrecognised bech32 witness program.'}}
  if(/^[13mn2][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(a)){const body=await b58check(a);if(body&&body.length===21){
    if(body[0]===0x6f||body[0]===0xc4)return testnet();
    if(body[0]===0)return{chain:'BTC',type:'Legacy (P2PKH)',st:'cond',cond:'This address has spent coins at least once',why:'The address is a hash of the key. The first spend puts the key in the signature script, so a reused P2PKH address is exposed.'};
    if(body[0]===5)return{chain:'BTC',type:'Script hash (P2SH)',st:'cond',cond:'This address has spent coins at least once',why:'The address is a hash of a redeem script, usually multisig or wrapped SegWit. The first spend reveals the script and its public keys.'}}}
  if(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)){const b=b58(a);if(b&&b.length===32){
    if(onCurve(b))return{chain:'SOL',type:'Ed25519 wallet (on curve)',st:'hot',why:'A Solana address is the raw Ed25519 public key, base58-encoded. It is exposed from the moment the account exists, before any transaction.'};
    return{chain:'SOL',type:'Program-derived address (off curve)',st:'safe',why:'This address is not a point on the Ed25519 curve, so no private key exists for it. It is controlled by a program. Its funds are only as safe as the authority keys of that program, which are usually normal exposed wallets.'}}}
  return{err:'Not a recognised Solana, Bitcoin or Ethereum address.'}}

// ---- Share links: https://pqxposed.vercel.app/#btc:<address> (also #eth:0x..., #sol:...) ----
// The address lives in the URL fragment, so it never reaches our server. Pure and offline, like classify().
const SHARE_CHAIN={btc:'BTC',eth:'ETH',sol:'SOL'};
const B58C='[1-9A-HJ-NP-Za-km-z]';
// True for anything that looks like a secret: seed phrase, WIF key, xprv, 32-byte hex key, Solana secret key.
// Deliberately broad: a false alarm costs one click, a missed secret costs someone their coins.
function looksSecret(s){
  const t=String(s??'').trim();if(!t)return false;
  const words=t.split(/[\s,;+_./-]+/).filter(Boolean);
  if(words.length>=12&&words.every(w=>/^[a-z]{2,10}$/i.test(w)))return true;
  if(/^(0x)?[0-9a-f]{64}$/i.test(t))return true;
  if(new RegExp(`^(?:[59]${B58C}{50}|[KLc]${B58C}{51})$`).test(t))return true;
  if(new RegExp(`^[xyztuv]prv${B58C}{100,115}$`).test(t))return true;
  if(new RegExp(`^${B58C}{86,88}$`).test(t))return true;
  if(new RegExp(`^6P${B58C}{56}$`).test(t))return true; // BIP38 encrypted private key, 58 chars
  if(new RegExp(`^S(?:${B58C}{21}|${B58C}{29})$`).test(t))return true; // mini private key, 22 or 30 chars (Solana addresses are 32 to 44)
  // A run of 3 or more lowercase words joined by spaces, +, %20 or / is seed-phrase shaped. Addresses never contain spaces or slashes.
  if(/(?:^|[^a-z])[a-z]+(?:(?:\s+|\+|%20|\/)[a-z]+){2,}(?![a-z])/.test(t))return true;
  if(/^\[\s*\d{1,3}(?:\s*,\s*\d{1,3}){31,}\s*\]$/.test(t))return true;
  return false;
}
const shareHash=(chain,a)=>`#${String(chain).toLowerCase()}:${a}`;
// -> {kind:'none'} not a share link (leave existing anchors like #how alone)
//    {kind:'secret'} looks like a private key or seed phrase: never look it up, never echo it
//    {kind:'invalid',reason,err?} link is a share link but the address is not valid for that chain
//    {kind:'ok',chain,a,r} safe to run check(a)
async function parseShareHash(hash){
  let h=String(hash??'');if(h[0]==='#')h=h.slice(1);
  if(!h)return{kind:'none'};
  let v;try{v=decodeURIComponent(h.replace(/\+/g,'%20'))}catch{return looksSecret(h)?{kind:'secret'}:{kind:'invalid',reason:'malformed'}}
  const m=/^(btc|eth|sol):([\s\S]*)$/i.exec(v);
  if(!m)return looksSecret(v)?{kind:'secret'}:{kind:'none'};
  const want=SHARE_CHAIN[m[1].toLowerCase()],a=m[2].trim();
  if(looksSecret(a))return{kind:'secret'};
  if(!a)return{kind:'invalid',reason:'empty'};
  if(a.length>140||/\s/.test(a))return{kind:'invalid',reason:'format'};
  const r=await classify(a);
  if(!r||r.err)return{kind:'invalid',reason:r&&r.testnet?'testnet':'address',err:r?r.err:'Empty'};
  if(r.chain!==want)return{kind:'invalid',reason:'chain'};
  return{kind:'ok',chain:r.chain,a,r};
}

export{classify,onCurve,b58,bech,looksSecret,parseShareHash,shareHash};
