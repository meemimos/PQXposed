// Real mainnet P2PK keys and block times, in Bitcoin Core `getblock <hash> 2` shape (only the fields
// the generator reads). Each key was checked against its well-known address: hash160 -> base58check.
export const KEYS = {
  genesis: '04678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5f', // 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa
  b1: '0496b538e853519c726a2c91e61ec11600ae1390813a627c66fb8be7947be63c52da7589379515d4e0a604f8141781e62294721166bf621e73a82cbf2342c858ee', // 12c6DSiU4Rq3P4ZxziKxzrL5LmMBrzjrJX
  b2: '047211a824f55b505228e4c3d5194c1fcfaa15a456abdf37f9b9d97a4040afc073dee6c89064984f03385237d92167c13e236446b417ab79a0fcae412ae3316b77', // 1HLoD9E4SDFFPDiYfNYnkBLQ85Y51J3Zb1
  b9: '0411db93e1dcdb8a016b49840f8c53bc1eb68a382e97b1482ecad7b148a6909a5cb2e0eaddfb84ccf9744464f82e160bfa9b8b64f9d4c03f999b8643f656b412a3', // 12cbQLTFMXRnSzktFkuoG3eHoMeFtpTu3S
  hal: '04ae1a62fe09c5f51b13905f07f06b99a2f7159b2225f374cd378d71302fa28414e7aab37397f554a7df5f142c21c1b7303b8a0626f1baded5c72a704f7e6cd84c', // 1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3
};
export const ADDR = {
  genesis: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
  b1: '12c6DSiU4Rq3P4ZxziKxzrL5LmMBrzjrJX', b1c: '1PKW9GWX2P2JhCSR17BXa4B8MJ4ozUjW9Y', // compressed-key address of the same key
  b2: '1HLoD9E4SDFFPDiYfNYnkBLQ85Y51J3Zb1',
  b9: '12cbQLTFMXRnSzktFkuoG3eHoMeFtpTu3S',
  hal: '1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3',
};
export const TIME = { 0: 1231006505, 1: 1231469665, 2: 1231469744, 9: 1231473279, 170: 1231731025 };
const pk = k => ({ type: 'pubkey', hex: (k.length / 2).toString(16) + k + 'ac' });
const coinbase = k => ({ vout: [{ scriptPubKey: pk(k) }] });
// Junk outputs the generator must skip: an off-curve point and a non-P2PK output.
const OFF_CURVE = '04' + '11'.repeat(64);
const BLOCKS = {
  0: [coinbase(KEYS.genesis)],
  1: [coinbase(KEYS.b1)],
  2: [coinbase(KEYS.b2)],
  9: [coinbase(KEYS.b9)],
  // Block 170: Satoshi pays Hal Finney 10 BTC (P2PK, not a coinbase) and 40 BTC change to the block 9 key.
  170: [{ vout: [] }, { vout: [{ scriptPubKey: pk(KEYS.hal) }, { scriptPubKey: pk(KEYS.b9) }] }],
  171: [{ vout: [{ scriptPubKey: pk(OFF_CURVE) }, { scriptPubKey: { type: 'pubkeyhash', hex: '76a914' + '00'.repeat(20) + '88ac' } }] }],
};
export const TIP = 171;
export function block(height) {
  return { height, time: TIME[height] ?? 1231006505 + height * 600, tx: BLOCKS[height] || [{ vout: [] }] };
}
