set -euo pipefail
sudo mkdir -p /var/jenkins_home /srv/repo; sudo chmod 777 /var/jenkins_home /srv/repo
git archive HEAD | tar -x -C /srv/repo
cd /srv/repo; git init -q -b main; git config user.email t@t; git config user.name t
for kind in tests failing; do
  sed "s#/main/install.sh#/$SHA/install.sh#; s#demo-shop/tests#demo-shop/$kind#; s#PROBEVIA_HOME = '/opt/probevia'#PROBEVIA_HOME = '/opt/probevia'; PROBEVIA_REF = '$SHA'#" examples/ci/Jenkinsfile | sed "s/'; PROBEVIA_REF/'\n    PROBEVIA_REF/" > Jenkinsfile
  git add -A; git commit -qm "$kind"; git branch -f "$kind"
done
git show tests:Jenkinsfile
mkdir -p /tmp/j; cat > /tmp/j/Dockerfile <<'D'
FROM jenkins/jenkins:lts
USER root
COPY --from=docker:cli /usr/local/bin/docker /usr/local/bin/docker
RUN jenkins-plugin-cli --plugins workflow-aggregator docker-workflow junit git
RUN git config --system --add safe.directory '*'
D
docker build -q -t j /tmp/j
sudo mkdir -p /var/jenkins_home/init.groovy.d
sudo tee /var/jenkins_home/init.groovy.d/jobs.groovy >/dev/null <<'G'
import jenkins.model.*
import org.jenkinsci.plugins.workflow.job.WorkflowJob
import org.jenkinsci.plugins.workflow.cps.CpsScmFlowDefinition
import hudson.plugins.git.*
['tests','failing'].each { b ->
  def job = Jenkins.instance.createProject(WorkflowJob, b)
  job.definition = new CpsScmFlowDefinition(new GitSCM([new UserRemoteConfig('file:///srv/repo',null,null,null)],[new BranchSpec(b)],null,null,[]), 'Jenkinsfile')
  job.save()
}
Thread.start { sleep 15000; ['tests','failing'].each { Jenkins.instance.getItem(it).scheduleBuild2(0) } }
G
docker run -d --name jenkins --user root -p 8080:8080 -v /var/run/docker.sock:/var/run/docker.sock -v /var/jenkins_home:/var/jenkins_home -v /srv/repo:/srv/repo \
  -e JAVA_OPTS="-Djenkins.install.runSetupWizard=false -Dhudson.plugins.git.GitSCM.ALLOW_LOCAL_CHECKOUT=true" j >/dev/null
ok=0
for kind in tests failing; do
  u=http://localhost:8080/job/$kind/1; r=null
  for i in $(seq 160); do r=$(curl -fs "$u/api/json" | jq -r .result || echo null); [ "$r" != null ] && [ -n "$r" ] && break; sleep 5; done
  curl -fs "$u/consoleText" | tail -40 || docker logs jenkins | tail -40
  echo "RESULT jenkins $kind result=$r"
  curl -fs "$u/testReport/api/json" | jq -c '"RESULT tests",{passCount,failCount}' || true
  curl -fs "$u/api/json" | jq -r '.artifacts[].relativePath' | grep -E "report.html|results.json|mp4|failed.png" | sed 's/^/RESULT artifact /' || true
  [ "$kind:$r" = tests:SUCCESS ] || [ "$kind:$r" = failing:FAILURE ] || [ "$kind:$r" = failing:UNSTABLE ] || ok=1
done
exit $ok
