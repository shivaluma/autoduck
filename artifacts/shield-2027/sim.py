"""Season model for Shield policies. Ducks are exchangeable (finish order = random permutation),
NORMAL card (last two lose), Luat rung pass-down, 2 Scars -> 1 Shield, a Shield that takes effect is burned."""
import random, statistics, sys

def season(n, weeks, policy, strategy, rng):
    scars = [0]*n; shields = [0]*n; used = [0]*n; last_used = [False]*n
    total_scars = [0]*n
    eff_per_race = []; innocent = 0; dealt = 0; dropped = 0; consecutive = 0; denied = 0; requests_total = 0
    burned_safe = 0
    for w in range(weeks):
        # requests
        req = []
        for p in range(n):
            if shields[p] < 1: continue
            if strategy == 'eager': want = True
            elif strategy == 'coin': want = rng.random() < 0.5
            elif strategy == 'burst': want = w >= weeks - max(3, weeks // 4)
            else: raise ValueError(strategy)
            if not want: continue
            if policy in ('cooldown', 'cap+cooldown') and last_used[p]: continue
            req.append(p)
        requests_total += len(req)
        if policy in ('cap', 'cap+cooldown'):
            k = max(1, n // 4)
            order = sorted(req, key=lambda p: (used[p], rng.random()))
            granted = set(order[:k]); denied += max(0, len(req) - k)
        else:
            granted = set(req)
        eff_per_race.append(len(granted))
        rank = list(range(n)); rng.shuffle(rank)          # rank[0] wins, rank[-1] is last
        raw_losers = set(rank[-2:])
        # pass-down: the two lowest unshielded ducks take the Scars
        recipients = [p for p in reversed(rank) if p not in granted][:2]
        dropped += 2 - len(recipients)
        for p in recipients:
            dealt += 1
            if p not in raw_losers: innocent += 1
            scars[p] += 1; total_scars[p] += 1
            if scars[p] >= 2: scars[p] -= 2; shields[p] += 1
        new_last = [False]*n
        for p in granted:
            shields[p] -= 1; used[p] += 1; new_last[p] = True
            if last_used[p]: consecutive += 1
            if p not in raw_losers: burned_safe += 1
        last_used = new_last
    return dict(eff=eff_per_race, innocent=innocent, dealt=dealt, dropped=dropped, consecutive=consecutive,
                denied=denied, requests=requests_total, spread=statistics.pstdev(total_scars), burned_safe=burned_safe,
                leftover=sum(shields))

def run(n, weeks, policy, strategy, seasons=4000, seed=1):
    rng = random.Random(seed)
    eff = []; inn = dealt = drop = cons = den = reqs = safe = left = 0; spread = []
    for _ in range(seasons):
        r = season(n, weeks, policy, strategy, rng)
        eff += r['eff']; inn += r['innocent']; dealt += r['dealt']; drop += r['dropped']; cons += r['consecutive']
        den += r['denied']; reqs += r['requests']; spread.append(r['spread']); safe += r['burned_safe']; left += r['leftover']
    races = len(eff)
    return dict(mean_eff=sum(eff)/races, p3=sum(1 for e in eff if e >= 3)/races, p_half=sum(1 for e in eff if e*2 >= n)/races,
                max_eff=max(eff), innocent=inn/max(1, dealt), dropped=drop/races, consecutive=cons/seasons,
                denied=den/max(1, reqs), spread=sum(spread)/len(spread), leftover=left/seasons)

if __name__ == '__main__':
    for n, weeks in ((8, 16), (10, 16), (8, 30)):
        print(f"\n## {n} ducks, {weeks} weeks, 4000 seasons each\n")
        print("| Players' habit | Policy | Shields in effect per race | races with >= 3 | most in one race | Scars landing outside the raw bottom two | back-to-back uses per season | requests denied | Shields left unused per season |")
        print("|---|---|---|---|---|---|---|---|---|")
        for strategy in ('eager', 'coin', 'burst'):
            for policy in ('today', 'cap', 'cooldown', 'cap+cooldown'):
                r = run(n, weeks, policy, strategy)
                print(f"| {strategy} | {policy} | {r['mean_eff']:.2f} | {r['p3']*100:.1f} % | {r['max_eff']} | {r['innocent']*100:.1f} % | {r['consecutive']:.2f} | {r['denied']*100:.1f} % | {r['leftover']:.2f} |")
