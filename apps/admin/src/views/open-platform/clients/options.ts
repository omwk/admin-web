export function secretPrefix(
  secret: { prefix: string } | { secret_prefix: string },
) {
  return 'secret_prefix' in secret ? secret.secret_prefix : secret.prefix;
}

export function activeGatewayGrants<
  T extends {
    expires_at: null | string;
    status: string;
  },
>(grants: T[], now = Date.now()) {
  return grants.filter(
    (grant) =>
      grant.status === 'active' &&
      (!grant.expires_at || Date.parse(grant.expires_at) > now),
  );
}

export function parseIpWhitelist(value: string) {
  return [
    ...new Set(
      value
        .split(/[\n,]/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

export function startSecretCountdown(
  onTick: (secondsRemaining: number) => void,
  onExpire: () => void,
) {
  let secondsRemaining = 60;
  const timer = setInterval(() => {
    secondsRemaining -= 1;
    onTick(secondsRemaining);
    if (secondsRemaining <= 0) {
      clearInterval(timer);
      onExpire();
    }
  }, 1000);
  return () => clearInterval(timer);
}
