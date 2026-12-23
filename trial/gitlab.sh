set -euo pipefail
mkdir -p trial-out
PASSWORD="$(openssl rand -hex 16)Aa1!"
URL=http://localhost:8929
docker run -d --name gl -p 8929:8929 --shm-size 256m -e GITLAB_ROOT_PASSWORD="$PASSWORD" \
  -e GITLAB_OMNIBUS_CONFIG="external_url '$URL'; prometheus_monitoring['enable']=false; puma['worker_processes']=0; sidekiq['concurrency']=5" \
  gitlab/gitlab-ce:latest >/dev/null
for i in $(seq 1 120); do [ "$(curl -s -o /dev/null -w '%{http_code}' $URL/users/sign_in)" = 200 ] && break; sleep 5; done
docker exec gl cat /opt/gitlab/version-manifest.txt | head -1
TOKEN="glpat-$(openssl rand -hex 10)"
docker exec gl gitlab-rails runner "t=User.find_by_username('root').personal_access_tokens.create!(scopes:[:api,:write_repository,:create_runner],name:'t',expires_at:7.days.from_now); t.set_token('$TOKEN'); t.save!"
api() { curl -sf -H "PRIVATE-TOKEN: $TOKEN" "$@"; }
api -X POST "$URL/api/v4/projects?name=trial" >/dev/null
RUNNER=$(api -X POST "$URL/api/v4/user/runners?runner_type=instance_type&run_untagged=true" | jq -r .token)
docker run -d --name runner --network host --entrypoint sh gitlab/gitlab-runner:latest -c "gitlab-runner register --non-interactive --url $URL --token $RUNNER --executor shell && gitlab-runner run --user root" >/dev/null
rm -rf /tmp/p && mkdir /tmp/p && cd /tmp/p && git init -qb main
cp -r "$GITHUB_WORKSPACE/test-results" .
mkdir -p examples/demo-shop && cp -r "$GITHUB_WORKSPACE/examples/demo-shop/probevia-results" examples/demo-shop/
cat > .gitlab-ci.yml <<X
probevia:
  script: exit 1
  artifacts:
    when: always
    paths: [examples/demo-shop/probevia-results/]
    reports:
      junit: test-results/junit.xml
X
git add -Af && git -c user.name=t -c user.email=t@example.com commit -qm t
git push -q "http://root:$TOKEN@localhost:8929/root/trial.git" main
for i in $(seq 1 60); do
  S=$(api "$URL/api/v4/projects/1/pipelines" | jq -r '.[0].status // "none"'); echo "$S"
  case "$S" in success|failed) break;; esac; sleep 5
done
sleep 15
P=$(api "$URL/api/v4/projects/1/pipelines" | jq -r '.[0].id')
api "$URL/api/v4/projects/1/pipelines/$P/test_report" | tee "$GITHUB_WORKSPACE/trial-out/gitlab-test-report.json" | jq .
cd "$GITHUB_WORKSPACE"
URL="$URL" PASSWORD="$PASSWORD" P="$P" node trial/gitlab-ui.mjs
