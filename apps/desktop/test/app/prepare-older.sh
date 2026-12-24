set -eu
key=$1
pnpm tauri signer generate --ci --password "" --write-keys "$key"
jq -n --arg pubkey "$(cat "$key.pub")" '{
  version: "0.0.9",
  plugins: {
    updater: {
      endpoints: ["http://127.0.0.1:4180/latest.json"],
      pubkey: $pubkey,
      dangerousInsecureTransportProtocol: true
    }
  }
}' > older.json
