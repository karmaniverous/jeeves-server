#!/bin/bash
# Jeeves plugins, drafted by jeeves-cloud-setup. Never fails: a failing setup script stops sessions from starting.
# No Node step: the plugins' hooks find or fetch the Node they need, and leave the session's `node` as it is.
{ claude plugin marketplace add <claude.marketplaceUrl>
  claude plugin install jeeves-<instance>@jeeves-<instance> -y
  claude plugin install jeeves-skills@jeeves-<instance> -y
} > /var/tmp/jeeves-setup.log 2>&1 || true
