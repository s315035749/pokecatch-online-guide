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

const formNamesJa: Record<number, string> = {
  487: 'ギラティナ（アナザーフォルム）', 648: 'メロエッタ（ボイスフォルム）',
  492: 'シェイミ（ランドフォルム）', 720: 'いましめられしフーパ'
};
const gateNotesJa: Record<number, string> = {
  132: 'ゼルネアスの解放には、通常色のメタモンを育て屋に預けてタマゴを50個かえします。',
  379: '通常色のレジスチルを手持ちに入れてレジギガスを解放します。',
  480: 'ディアルガとパルキアの解放には湖の3匹を全て所持する必要があります。',
  481: 'ディアルガとパルキアの解放には湖の3匹を全て所持する必要があります。',
  482: 'ディアルガとパルキアの解放には湖の3匹を全て所持する必要があります。',
  492: 'ランドフォルムのシェイミを連れて、スカイフォルムに必要な花を入手します。',
  616: 'チョボマキを連れてカブルモをシュバルゴに進化させます。チョボマキは手元に残ります。',
  640: 'ビリジオンを手持ちに入れてケルディオを解放します。',
  641: 'トルネロスとボルトロスを連れて通常色のランドロスを解放します。',
  642: 'トルネロスとボルトロスを連れて通常色のランドロスを解放します。ボルトロスのれいじゅうフォルムの解放にも所持が必要です。',
  645: 'イッシュ地方14番道路でのうつしかがみのドロップと、ランドロスのれいじゅうフォルムの解放に必要です。',
  720: 'いましめられしフーパのエリートIをクリアし、いましめのツボを入手してときはなたれしフーパを解放します。'
};

export function useCorePoolLabels() {
  const { isEn, isJa, t, pokeName } = useLocale();
  function name(form: Form) {
    if (isJa.value) return formNamesJa[form.id] || pokeName(form.id);
    return isEn.value ? formNames[form.id] || pokeName(form.id) : form.name;
  }
  function purpose(member: Member) {
    if (member.role === 'gate') return t(member.note, gateNotes[member.key], gateNotesJa[member.key]);
    if (member.key === 226) {
      return t('异色 R5，喜涩、嫌辣。用于原始固拉多异色捕获战。',
        'Shiny R5, likes Dry and dislikes Spicy. Used to catch Shiny Primal Groudon.', '色違い R5。しぶい味が好きで、からい味が苦手。色違いのゲンシグラードンの捕獲戦で使います。');
    }
    const rank = member.note.match(/R\d+/)?.[0];
    return member.note.includes('持有')
      ? t(`普通 ${rank}，还需持有或带队解锁。`, `Regular ${rank}. Also required to unlock an encounter.`, '通常色 ' + rank + '。解放条件として所持または同行も必要です。')
      : t(`普通 ${rank}，仅出战。`, `Regular ${rank}. Battle only.`, '通常色 ' + rank + '。バトルのみ。');
  }
  return { formNames, name, purpose };
}
