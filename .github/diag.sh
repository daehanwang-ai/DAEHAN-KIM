D='projects/demo-semex/databases/ai-studio-android-bluefact-7518fa92-3779-43b5-a740-109c0b9300d2/documents'
B=http://127.0.0.1:8085/v1/$D
t() { echo "== $1"; shift; curl -s -i "$@" | tr -d '\r' | sed -n '1p;/^$/,$p' | head -20; echo; }
BODY="{\"documents\":[\"$D/access/owner\"]}"
t "batchGet json owner" -X POST "$B:batchGet" -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' -d "$BODY"
t "batchGet text owner" -X POST "$B:batchGet" -H 'Authorization: Bearer owner' -H 'Content-Type: text/plain' -d "$BODY"
t "batchGet json key" -X POST "$B:batchGet?key=x" -H 'Content-Type: application/json' -d "{\"documents\":[\"$D/public/portal\"]}"
t "commit json" -X POST "$B:commit" -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' -d "{\"writes\":[{\"update\":{\"name\":\"$D/public/portal\",\"fields\":{\"a\":{\"integerValue\":\"1\"}}},\"currentDocument\":{\"exists\":false}}]}"
t "batchGet json key 2" -X POST "$B:batchGet?key=x" -H 'Content-Type: application/json' -d "{\"documents\":[\"$D/public/portal\"]}"
t "batchGet text key 2" -X POST "$B:batchGet?key=x" -H 'Content-Type: text/plain' -d "{\"documents\":[\"$D/public/portal\"]}"
t "denied" -X POST "$B:batchGet?key=x" -H 'Content-Type: text/plain' -d "{\"documents\":[\"$D/employees/1\"]}"
t "runQuery" -X POST "$B:runQuery" -H 'Authorization: Bearer owner' -H 'Content-Type: text/plain' -d '{"structuredQuery":{"from":[{"collectionId":"public"}]}}'
t "count" -X POST "$B:runAggregationQuery" -H 'Authorization: Bearer owner' -H 'Content-Type: text/plain' -d '{"structuredAggregationQuery":{"structuredQuery":{"from":[{"collectionId":"public"}]},"aggregations":[{"alias":"n","count":{}}]}}'
