import json, sys, os
spec=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','ai_persona','questions_spec.json'),encoding='utf-8'))
i=json.load(open(sys.argv[1],encoding='utf-8')); o=json.load(open(sys.argv[2],encoding='utf-8'))
err=[p for p in i if p not in o or o[p].get('Q3') not in spec['Q3']['options']]
print('OK' if not err else f'{len(err)} λάθη: {err[:20]}')
