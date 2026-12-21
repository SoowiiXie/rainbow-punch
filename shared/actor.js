const siteMcpActor = Object.freeze({ id: null, auth_version: null, username: 'site-mcp', role: 'super' });
const actorGuard = '(? = 1 OR EXISTS (SELECT 1 FROM accounts actor WHERE actor.id = ? AND actor.active = 1 AND actor.must_change = 0 AND actor.auth_version = ?))';
const actorBindings = account => [Number(account === siteMcpActor), account.id, account.auth_version];
