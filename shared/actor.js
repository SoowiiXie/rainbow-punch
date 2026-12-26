const siteMcpActor = Object.freeze({ id: null, auth_version: null, username: 'site-mcp', role: 'super' });
// 由 AI 操作：站主轉接，或幹部在通用入口授權的帳號。同名隊員不自動更新等較保守的規則共用這個判斷。
const isMcpActor = account => account === siteMcpActor || account.viaMcp === true;
const actorGuard = '(? = 1 OR EXISTS (SELECT 1 FROM accounts actor WHERE actor.id = ? AND actor.active = 1 AND actor.must_change = 0 AND actor.auth_version = ?))';
const actorBindings = account => [Number(account === siteMcpActor), account.id, account.auth_version];
