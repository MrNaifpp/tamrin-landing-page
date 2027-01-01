#!/usr/bin/env python3
"""Builds app/assets/map/places.json, the towns and villages «من وين طال عمرك؟»
looks through as he types, and copies the regions' outlines beside it.

    python3 tools/build-places.py <overpass answer.json> <SaudiRegions.json>

The first file is what OpenStreetMap's Overpass answers to QUERY below. The
second is the app's own (Sirr/features/home/MatchAwardWalkout). Both are
© OpenStreetMap contributors, under the ODbL, and so is what this writes.
"""
import json, math, re, sys
from pathlib import Path

QUERY = """
[out:json][timeout:120];
area["ISO3166-1"="SA"][admin_level=2]->.sa;
node(area.sa)["place"~"^(city|town|village|hamlet|suburb|neighbourhood|quarter)$"]["name"];
out qt;
"""

OUT = Path(__file__).resolve().parent.parent / 'app' / 'assets' / 'map'
KINDS = {'city': 'city', 'town': 'town', 'village': 'village', 'hamlet': 'village',
         'suburb': 'district', 'neighbourhood': 'district', 'quarter': 'district'}

# As their people and the government write them, where the map has another way.
CALLED = {'مكة': 'مكة المكرمة', 'جيزان': 'جازان', 'ضبا': 'ضباء', 'فيفا': 'فيفاء', 'الحايط': 'الحائط',
          'قلوه': 'قلوة', 'سبت العلاية': 'سبت العلايا', 'قبه': 'قبة', 'مدينة الملك عبد الله الاقتصادية': 'مدينة الملك عبدالله الاقتصادية',
          'المليدا': 'المليداء', 'هداة الشام': 'هدى الشام', 'بئر ابن هرماس': 'بئر بن هرماس', 'فرعة طريب': 'طريب',
          'وادي ابن هشبل': 'وادي بن هشبل', 'ذو عين': 'ذي عين', 'عقله الصقور': 'عقلة الصقور'}

KEPT = {'قرية العليا'}

# Known places the map draws as areas and not as points.
MORE = [('village', 'sa-11', 'ذي عين', 19.931, 41.443), ('village', 'sa-11', 'بني كبير', 19.932, 41.568),
        ('village', 'sa-10', 'المجمع', 17.764, 43.966), ('village', 'sa-12', 'النبك أبو قصر', 30.294, 38.701),
        ('district', 'sa-05', 'اللسيب', 26.26, 43.938), ('town', 'sa-04', 'العديد', 22.26, 53.519)]

# Governorates known by a name their main town does not carry: at that town.
ALSO = {'الخرج': 'السيح', 'الأفلاج': 'ليلى', 'بلقرن': 'سبت العلايا', 'الحرث': 'الخوبة', 'بني مالك': 'الدائر',
        'القرى': 'الأطاولة', 'العرضيات': 'نمرة', 'وادي الفرع': None}

MARKS = re.compile('[\u064b-\u0652\u0670\u0640\u200c-\u200f\u202a-\u202e]')
NOT_A_HOME = re.compile(r'(^|\s)(ال|لل)?(مخطط|مصنع|محطة|سكن|مجمع|إسكان|اسكان|مزرعة|مزارع|استراحة|استراحات|شركة|مستشفى|جامعة|قاعدة|مطار|مشروع|'
                        r'ميناء|معسكر|كمب|كمبوند|محجر|قصر|قصور|منتجع|بلك|بلوك|صناعية|مجتمع|عسكرية|طريق|كيلو|إدارة|مدرسة|مسجد|سوق|محمية|شاليهات|فلل|عمائر|دوار|تقاطع)(\s|$)')


def clean(name):
    name = MARKS.sub('', name).strip()
    name = re.sub(r'\s+', ' ', name)
    if name not in KEPT and 'الملك' not in name:
        name = re.sub(r'^(هجرة|قرية|قريه|مدينة|محافظة|مركز|حي|ضاحية) (?=\S)', '', name)
    name = re.sub(r'(^|\s)[اأ]بو ?(?=\S)', r'\1أبو ', name)
    name = re.sub(r'(^|\s)[اأ]م (?=\S)', r'\1أم ', name)
    return CALLED.get(name, name)


def plain(name):
    return re.sub('[أإآٱ]', 'ا', name).replace('ة', 'ه').replace('ى', 'ي').replace('ئ', 'ي').replace('ء', '').replace(' ', '')


def inside(rings, lon, lat):
    hit = False
    for ring in rings:
        j = len(ring) - 1
        for i in range(len(ring)):
            a, b = ring[i], ring[j]
            if (a[1] > lat) != (b[1] > lat) and lon < (b[0] - a[0]) * (lat - a[1]) / (b[1] - a[1]) + a[0]:
                hit = not hit
            j = i
    return hit


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * math.cos(math.radians(a[0])))


def region_of(regions, lat, lon):
    for region in regions:
        if inside(region['rings'], lon, lat):
            return region['id']
    # The outlines are simplified, so a place on the shore can fall just
    # outside all of them: it belongs to the nearest.
    near = min(((min(km((lat, lon), (p[1], p[0])) for ring in r['rings'] for p in ring)), r['id']) for r in regions)
    return near[1] if near[0] < 30 else None


def main(answer, outlines):
    regions = json.loads(Path(outlines).read_text())['regions']
    found, seats = list(MORE), {}
    for node in json.loads(Path(answer).read_text())['elements']:
        tags = node['tags']
        name = tags.get('name:ar') or tags['name']
        if not re.search('[\u0621-\u064a]', name):
            continue
        name = clean(name.split('/')[0].split('،')[0].split('(')[0])
        if not 2 <= len(name) <= 40 or re.search(r'[A-Za-z0-9٠-٩"#+\-]', name) or NOT_A_HOME.search(name):
            continue
        region = region_of(regions, node['lat'], node['lon'])
        if region:
            found.append((KINDS[tags['place']], region, name, node['lat'], node['lon']))

    order = ['city', 'town', 'village', 'district']
    found.sort(key=lambda row: order.index(row[0]))
    kept, by_name = [], {}
    for row in found:
        # One place is often drawn twice, as a village and as its first hamlet.
        twins = by_name.setdefault(plain(row[2]), [])
        if any(km((row[3], row[4]), (twin[3], twin[4])) < (12 if row[0] != 'district' else 3) for twin in twins):
            continue
        twins.append(row)
        kept.append(row)
        if row[0] in ('city', 'town'):
            seats.setdefault(row[2], row)
    for name, seat in ALSO.items():
        if seat and seat in seats and name not in seats:
            kept.append(('town', *seats[seat][1:2], name, *seats[seat][3:]))

    book = {}
    for kind, region, name, lat, lon in sorted(kept, key=lambda row: (order.index(row[0]), row[1], row[2])):
        book.setdefault(kind, {}).setdefault(region, []).append(f'{name},{round(lat * 1000)},{round(lon * 1000)}')
    OUT.mkdir(parents=True, exist_ok=True)
    source = '© OpenStreetMap contributors, ODbL 1.0 (openstreetmap.org/copyright)'
    text = json.dumps({'source': source, **{kind: {r: ';'.join(rows) for r, rows in per.items()} for kind, per in book.items()}},
                      ensure_ascii=False, separators=(',', ':'))
    (OUT / 'places.json').write_text(text)
    (OUT / 'regions.json').write_text(json.dumps({'source': source, **{k: v for k, v in json.loads(Path(outlines).read_text()).items() if k != 'source'}},
                                                 ensure_ascii=False, separators=(',', ':')))
    print({kind: sum(len(rows) for rows in per.values()) for kind, per in book.items()}, len(text.encode()), 'bytes')


main(*sys.argv[1:3])
