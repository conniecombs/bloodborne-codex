"""Offline regression tests. Run python scripts/test_evidence.py from the project."""
import copy
import json
from pathlib import Path
import unittest

if __package__:
    from .evidence import prepare_evidence
else:
    from evidence import prepare_evidence

ROOT = Path(__file__).resolve().parents[1]


def bundle(name):
    js = (ROOT / 'assets' / 'data' / ('bb_' + name + '.js')).read_text(encoding='utf-8')
    return json.loads(js.split(' = ', 1)[1].rstrip(';\n'))


class ArchiveTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.story, cls.world, cls.fates, cls.items, cls.lines, cls.chars = [
            bundle(name) for name in ('story', 'world', 'endings', 'items', 'dialogue', 'characters')]
        cls.chapters = [ch for era in cls.story['eras'] for ch in era['chapters']]
        cls.questions = cls.story['mysteries_resolved']
        cls.by_id = {row['id']: row for row in [*cls.chapters, *cls.questions,
            *cls.fates['endings'], *cls.world['outer_gods_and_divine_forces'],
            *cls.world['regions'], *cls.world['factions_and_orders']]}

    def validate(self, story):
        errors = []
        prepare_evidence(story, self.world, self.fates, self.items, self.lines, self.chars, errors)
        return errors

    def test_archive(self):
        self.assertEqual(self.validate(self.story), [])
        citations = [c for row in self.by_id.values() for c in row['citations']]
        self.assertGreaterEqual(len(citations), 450)
        self.assertTrue(all(c['verified'] for c in citations))
        self.assertTrue(all(ch['summary'] for ch in self.chapters))
        self.assertTrue(all(m['key_figures'] for m in self.questions))
        self.assertTrue(self.questions[2]['citations'][4]['cut'])
        self.assertFalse(self.questions[2]['citations'][5]['cut'])

    def test_reviewed_passages(self):
        # One-based source positions in the original editorial lists.
        nurse = {'item_id': 'goods_4323'}
        plea = {'speaker_id': 'gehrman', 'line_ids': [501401, 501402, 501403]}
        priest = {'speaker_id': 'fishing_hamlet_priest', 'line_ids': [10700000, 10700001]}
        curse = {**priest, 'line_ids': [10700000, 10700001, 10700002]}
        prayer = {'speaker_id': 'orphan_of_kos_closing_prayer', 'line_ids': [10700600, 10700601]}
        checks = [
            ('ch_09_blasphemous_expedition_gehrman_maria', 6, priest),
            ('ch_19_plain_doll_and_gehrmans_solitude', 6, plea),
            ('ch_25_mensis_audience_with_mergo_and_roms_veil', 2, nurse),
            ('ch_32_nightmare_of_mensis_mergos_wet_nurse_burning_dream', 5, nurse),
            ('ch_38_fishing_hamlet_orphan_of_kos_benediction', 1, curse),
            ('ch_38_fishing_hamlet_orphan_of_kos_benediction', 6, prayer),
            ('mystery_02_fishing_hamlet_kos', 4, curse),
            ('mystery_03_conception_hunters_dream', 6, plea),
            ('mergos_wet_nurse', 1, nurse),
            ('fishing_hamlet', 1, priest),
            ('the_old_hunters_sweet_child_of_kos', 2, {**prayer, 'line_ids': [10700601]}),
        ]
        for key, n, target in checks:
            with self.subTest(key=key, citation=n):
                cite = self.by_id[key]['citations'][n-1]
                for field, expected in target.items():
                    self.assertEqual(cite[field], expected)

    def test_wrong_variant_and_short_or_disordered_lines_fail(self):
        story = copy.deepcopy(self.story)
        story['eras'][4]['chapters'][4]['citations'][1]['item_id'] = 'goods_4320'
        story['mysteries_resolved'][1]['citations'][3]['line_ids'] = [10700000]
        story['mysteries_resolved'][2]['citations'][5]['line_ids'] = [501401, 501403]
        errors = self.validate(story)
        self.assertEqual(len(errors), 3, errors)


if __name__ == '__main__':
    unittest.main()
