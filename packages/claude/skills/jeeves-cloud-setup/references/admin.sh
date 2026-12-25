# What jeeves-tools needs in a session, for people with the jeeves-admin plugin. jeeves-tools isn't
# installed here: no plugin is there yet when this script runs, and the plugin's start hook installs it.
(
  D=$(mktemp -d) && cd "$D" || exit 1
  F=
  get() { curl -fsSL --retry 2 "$1" -o "$2"; }
  has() { command -v "$1"; }
  # OpenSSH and the Session Manager plugin: jeeves-tools reaches an instance over SSH through AWS.
  { has ssh && has ssh-keygen; } || { apt-get update; apt-get install -y openssh-client; } || F=1
  has session-manager-plugin || {
    get https://s3.amazonaws.com/session-manager-downloads/plugin/latest/ubuntu_64bit/session-manager-plugin.deb p.deb &&
      dpkg -i p.deb
  } || F=1
  # AWS CLI 2.22 or later: older ones can't sign in with a link and a code the way jeeves-tools asks.
  A=$(aws --version | sed -n 's|^aws-cli/\([0-9.]*\).*|\1|p')
  [ "$(printf '%s\n' 2.22.0 "${A:-0}" | sort -V | head -n 1)" = 2.22.0 ] || {
    get https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip a.zip && unzip -q a.zip && ./aws/install --update
  } || F=1
  # AWS sign-in profiles: names and account settings, never a key. A section already there is kept.
  mkdir -p ~/.aws
  section() { grep -qsxF "[$1]" ~/.aws/config || printf '%s\n' '' "[$1]" "${@:2}" >> ~/.aws/config; }
  section 'sso-session <session>' 'sso_start_url = <start URL>' 'sso_region = <Identity Center region>' \
    'sso_registration_scopes = sso:account:access' || F=1
  section 'profile <profile>' 'sso_session = <session>' 'sso_account_id = <account id>' \
    'sso_role_name = <role>' 'region = <region>' || F=1
  rm -rf "$D"
  [ -z "$F" ]
) > /var/tmp/jeeves-admin.log 2>&1 || echo "jeeves-admin: setup incomplete; see /var/tmp/jeeves-admin.log"
