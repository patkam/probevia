mkdir -p trial-out
cat > /tmp/show.command <<X
cd "$PWD"
export PATH="$PATH"
unset CI
(node examples/demo-shop/server.mjs >/dev/null 2>&1 &)
sleep 2
node packages/cli/dist/main.js run examples/demo-shop/failing --config examples/demo-shop/probevia.config.yaml --timeout 2s
X
chmod +x /tmp/show.command
open -a Terminal /tmp/show.command
sleep 15
screencapture -x trial-out/macos-terminal.png || true
for f in macos-terminal darwin-safari; do
  [ -f trial-out/$f.png ] || continue
  sips -Z 1300 -s format jpeg -s formatOptions 50 trial-out/$f.png --out /tmp/$f.jpg >/dev/null
  base64 -i /tmp/$f.jpg | tr -d '\n' | fold -w 4000 | sed "s/^/IMG $f /"
  echo
done
