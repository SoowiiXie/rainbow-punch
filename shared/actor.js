// 由本人 OAuth 授權的 AI 操作；與一般登入共用帳號狀態及版本守衛。
const isMcpActor = account => account.viaMcp === true;
const actorGuard = 'EXISTS (SELECT 1 FROM accounts actor WHERE actor.id = ? AND actor.active = 1 AND actor.must_change = 0 AND actor.auth_version = ?)';
const actorBindings = account => [account.id, account.auth_version];
