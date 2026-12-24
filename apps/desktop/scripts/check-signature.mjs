import { createHash, createPublicKey, verify } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const [installer, signature] = process.argv.slice(2);
const config = JSON.parse(
  await readFile(
    join(import.meta.dirname, "../src-tauri/tauri.conf.json"),
    "utf8",
  ),
);

const linesOf = (text) =>
  Buffer.from(text, "base64").toString("utf8").trim().split("\n");

function readKey(text) {
  const bytes = Buffer.from(linesOf(text)[1] ?? "", "base64");
  if (bytes.length !== 42) throw new Error("tauri.conf.json has no public key");
  const x = bytes.subarray(10).toString("base64url");
  return {
    id: bytes.subarray(2, 10),
    key: createPublicKey({
      key: { kty: "OKP", crv: "Ed25519", x },
      format: "jwk",
    }),
  };
}

const { id, key } = readKey(config.plugins.updater.pubkey);
const signed = Buffer.from(
  linesOf(await readFile(signature, "utf8"))[1],
  "base64",
);
const digest = createHash("blake2b512")
  .update(await readFile(installer))
  .digest();
if (
  !signed.subarray(2, 10).equals(id) ||
  !verify(null, digest, key, signed.subarray(10))
) {
  throw new Error(
    "the installer was not signed with the key that installed apps trust",
  );
}
console.log("installed apps will accept this installer");
