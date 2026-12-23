set -euo pipefail
api=http://gitlab.test/api/v4
docker network create gl
docker run -d --name gitlab --network gl --hostname gitlab.test --network-alias gitlab.test -p 80:80 --shm-size 256m \
  -e GITLAB_ROOT_PASSWORD=Tr1al-only-Pw-98x -e GITLAB_OMNIBUS_CONFIG="external_url 'http://gitlab.test'; puma['worker_processes']=0; prometheus_monitoring['enable']=false; sidekiq['concurrency']=5" \
  gitlab/gitlab-ce:latest >/dev/null
echo "127.0.0.1 gitlab.test" | sudo tee -a /etc/hosts
for i in $(seq 90); do curl -fs -o /dev/null http://gitlab.test/users/sign_in && break; sleep 8; done
docker exec gitlab gitlab-rails runner "t=User.find_by_username('root').personal_access_tokens.create!(name:'t',scopes:['api','write_repository','create_runner'],expires_at:5.days.from_now); t.set_token('trial-token-12345678901'); t.save!"
H="PRIVATE-TOKEN: trial-token-12345678901"
id=$(curl -fs -H "$H" "$api/projects" -d name=trial -d visibility=public | jq .id)
tok=$(curl -fs -H "$H" "$api/user/runners" -d runner_type=instance_type -d run_untagged=true | jq -r .token)
docker run -d --name runner --network gl -v /var/run/docker.sock:/var/run/docker.sock gitlab/gitlab-runner:latest >/dev/null
docker exec runner gitlab-runner register --non-interactive --url http://gitlab.test --token "$tok" --executor docker --docker-image node:26 --docker-network-mode gl
rm -rf /tmp/p; mkdir /tmp/p; git archive HEAD | tar -x -C /tmp/p; cd /tmp/p
git init -q -b main; git config user.email t@t; git config user.name t
for kind in tests failing; do
  sed "s#/main/install.sh#/$SHA/install.sh#; s#demo-shop/tests#demo-shop/$kind#" examples/ci/gitlab-ci.yml > .gitlab-ci.yml
  echo "variables: { PROBEVIA_REF: '$SHA' }" >> .gitlab-ci.yml
  cat .gitlab-ci.yml
  git add -A; git commit -qm "$kind"; git push -q "http://root:trial-token-12345678901@gitlab.test/root/trial.git" HEAD:main
  sha=$(git rev-parse HEAD); status=none
  for i in $(seq 90); do
    p=$(curl -fs -H "$H" "$api/projects/$id/pipelines?sha=$sha"); status=$(jq -r '.[0].status' <<<"$p")
    case $status in success|failed) break;; esac; sleep 5
  done
  pid=$(jq '.[0].id' <<<"$p")
  jid=$(curl -fs -H "$H" "$api/projects/$id/pipelines/$pid/jobs" | jq '.[0].id')
  curl -fs -H "$H" "$api/projects/$id/jobs/$jid/trace" | tail -25
  echo "RESULT gitlab $kind status=$status"
  sleep 15
  curl -fs -H "$H" "$api/projects/$id/pipelines/$pid/test_report_summary" | jq -c '"RESULT tests", .total'
  curl -fsL -H "$H" "$api/projects/$id/jobs/$jid/artifacts" -o a.zip && unzip -l a.zip | grep -E "report.html|results.json|\.mp4|failed.png" | sed 's/^/RESULT artifact /'
  rm -f a.zip
  [ "$kind:$status" = tests:success ] || [ "$kind:$status" = failing:failed ]
done
