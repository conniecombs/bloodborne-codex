"""Validate pinned citations against the local archive. No network or external dependencies."""
import re
import unicodedata

LEVELS = {'Confirmed', 'Strongly supported', 'Interpretation', 'Unresolved'}


def words(text):
    """Compare complete passages without line wrapping or punctuation changes."""
    return re.findall(r'\w+', unicodedata.normalize('NFKC', text.casefold()))


def put_unique(index, key, value, errors):
    if key is None or key in index:
        errors.append(f"Missing or repeated archive ID {key}")
    index[key] = value


def prepare_evidence(story, world, endings, items, dialogue, characters, errors):
    item_index, speakers, targets = {}, {}, set()
    for item in items['items']:
        put_unique(item_index, item['id'], item, errors)

    cut_count = 0
    for speaker in dialogue['speakers']:
        lines = {}
        for section in speaker['sections']:
            for line in section['lines']:
                labels = [line['notes'], section['context'], speaker['name']]
                line['cut'] = any(re.search(r'\bcut\s*(?:/|&)\s*unused\b', s, re.I) for s in labels)
                cut_count += int(line['cut'])
                put_unique(lines, line['fmg_id'], line, errors)
        put_unique(speakers, speaker['speaker_id'], lines, errors)
    dialogue['meta']['cut_lines'] = cut_count

    chapters = [c for era in story['eras'] for c in era['chapters']]
    mysteries = story['mysteries_resolved']
    names = {c['name'] for c in characters['characters']}
    for m in mysteries:
        if (m['evidence'] not in LEVELS or not m['answer_short'] or not m['reason'] or
                not m['counterpoint'] or not 1 <= m['lead_citation'] <= len(m['citations']) or
                not m['key_figures'] or not set(m['key_figures']) <= names):
            errors.append(f"{m['id']} has incomplete evidence or missing key figures")

    pages = [*chapters, *mysteries, *endings['endings'], *world['outer_gods_and_divine_forces'],
             *world['factions_and_orders'], *world['regions']]
    for page in pages:
        for n, cite in enumerate(page['citations'], 1):
            location = f"{page['id']} citation {n}"
            if location in targets:
                errors.append(f"Duplicate {location}")
            targets.add(location)
            cite['verified'] = False
            if cite.get('game') != 'Bloodborne':
                errors.append(f"Wrong or missing game on {location}")
                continue
            if cite.get('type') == 'item':
                item = item_index.get(cite.get('item_id'))
                if not item or item['name'] != cite.get('source'):
                    errors.append(f"Missing or mismatched item on {location}")
                    continue
                passage = item['caption']
            elif cite.get('type') == 'dialogue':
                lines = speakers.get(cite.get('speaker_id'), {})
                ids = cite.get('line_ids') or []
                if not ids or any(i not in lines for i in ids):
                    errors.append(f"Invalid speaker or line ID on {location}")
                    continue
                order = list(lines)
                start = order.index(ids[0])
                if order[start:start + len(ids)] != ids:
                    errors.append(f"Noncontiguous lines on {location}")
                    continue
                passage = ' '.join(lines[i]['text'] for i in ids)
                cite['cut'] = any(lines[i]['cut'] for i in ids)
            else:
                errors.append(f"Unknown source type on {location}")
                continue
            needle, haystack = words(cite.get('quote', '')), words(passage)
            if not needle or not any(haystack[i:i + len(needle)] == needle for i in range(len(haystack))):
                errors.append(f"Passage does not contain the complete quote on {location}")
                continue
            cite['verified'] = True
    print(f"Checked {len(targets)} citations and {cut_count} lines tagged cut or unused.")
