import type { data } from '../utils/corePools.data';
import { useLocale } from '../utils/i18n';

type Member = typeof data.members[number];
type Form = Member['forms'][number];

const formNames: Record<number, string> = {
  487: 'Giratina (Altered Forme)', 648: 'Meloetta (Aria Forme)',
  492: 'Shaymin (Land Forme)', 720: 'Hoopa Confined'
};
const gateNotes: Record<number, string> = {
  132: 'Use regular Ditto at the Day Care to hatch 50 eggs for Xerneas.',
  379: 'Bring regular Registeel to unlock Regigigas.',
  480: 'Own all three lake guardians for Dialga and Palkia.',
  481: 'Own all three lake guardians for Dialga and Palkia.',
  482: 'Own all three lake guardians for Dialga and Palkia.',
  492: 'Bring Land Forme Shaymin to collect the flower for Sky Forme.',
  616: 'Bring Shelmet to evolve Karrablast into Escavalier. You keep Shelmet.',
  640: 'Bring Virizion to unlock Keldeo.',
  641: 'Bring Tornadus and Thundurus to unlock regular Landorus.',
  642: 'Bring both genies for regular Landorus. Keep Thundurus for its Therian Forme.',
  645: 'Needed for the Reveal Glass drop on Unova Route 14 and Therian Landorus.',
  720: 'Clear Hoopa Confined Elite I for the bottle to unlock Hoopa Unbound.'
};

export function useCorePoolLabels() {
  const { isEn, t, pokeName } = useLocale();
  function name(form: Form) {
    return isEn.value ? formNames[form.id] || pokeName(form.id) : form.name;
  }
  function purpose(member: Member) {
    if (member.role === 'gate') return isEn.value ? gateNotes[member.key] : member.note;
    if (member.key === 226) {
      return t('异色 R5，喜涩、嫌辣。用于原始固拉多异色捕获战。',
        'Shiny R5, likes Dry and dislikes Spicy. Used to catch Shiny Primal Groudon.');
    }
    const rank = member.note.match(/R\d+/)?.[0];
    return member.note.includes('持有')
      ? t(`普通 ${rank}，还需持有或带队解锁。`, `Regular ${rank}. Also required to unlock an encounter.`)
      : t(`普通 ${rank}，仅出战。`, `Regular ${rank}. Battle only.`);
  }
  return { formNames, name, purpose };
}
