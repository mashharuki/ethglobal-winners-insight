#!/usr/bin/env bash
# 手元の AWS 認証で公開設定だけを同期する。CI に CloudFormation の参照権限を渡さない。
set -euo pipefail
export AWS_REGION=ap-northeast-1
repo=mashharuki/ethglobal-winners-insight
outputs() {
  aws cloudformation describe-stacks --stack-name "$1" --query 'Stacks[0].Outputs' --output json |
    jq -e 'map({key: .OutputKey, value: .OutputValue}) | from_entries'
}
infra=$(outputs CdkStack)
publisher=$(outputs ewi-dev-github-amplify)
# 出力を丸ごと公開せず、ビルドと配信に必要な値だけを選ぶ。
vars=$(jq -ne --argjson app "$infra" --argjson cd "$publisher" '{
  AMPLIFY_APP_ID: $cd.AmplifyAppId,
  AMPLIFY_ROLE_ARN: $cd.RoleArn,
  VITE_API_BASE_URL: $app.ApiBaseUrl,
  VITE_CHAT_URL: $app.ChatUrl,
  VITE_CHAT_DOMAIN: $app.ChatDomainUrl,
  VITE_CHAT_CLIENT_ID: $app.ChatClientId
} | select(all(.[]; type == "string" and length > 0))')
for key in $(jq -r 'keys[]' <<< "$vars"); do
  echo "Sync $key"
  gh variable set "$key" --repo "$repo" --body "$(jq -r --arg k "$key" '.[$k]' <<< "$vars")"
done
