// Standard crew/cast positions in call-sheet department order, EN + ES. Used as a
// reminder list and to prefill the add-position form; titles are stored as plain text in
// the language the owner was using, so nothing here is a schema.

export type Lang = 'en' | 'es';
interface Label { en: string; es: string }

export interface CatalogPosition {
  id: string;
  label: Label;
}

export interface CatalogDepartment {
  id: string;
  kind: 'crew' | 'cast';
  label: Label;
  positions: CatalogPosition[];
}

const p = (id: string, en: string, es: string): CatalogPosition => ({ id, label: { en, es } });

export const POSITION_CATALOG: CatalogDepartment[] = [
  { id: 'direction', kind: 'crew', label: { en: 'Direction', es: 'Dirección' }, positions: [
    p('director', 'Director', 'Director'),
    p('writer', 'Screenwriter', 'Guionista'),
    p('ad1', '1st Assistant Director', '1er asistente de dirección'),
    p('ad2', '2nd Assistant Director', '2do asistente de dirección'),
    p('scriptSupervisor', 'Script Supervisor', 'Script / continuista')
  ] },
  { id: 'production', kind: 'crew', label: { en: 'Production', es: 'Producción' }, positions: [
    p('execProducer', 'Executive Producer', 'Productor ejecutivo'),
    p('producer', 'Producer', 'Productor'),
    p('lineProducer', 'Line Producer', 'Productor de línea'),
    p('productionManager', 'Production Manager', 'Jefe de producción'),
    p('productionCoordinator', 'Production Coordinator', 'Coordinador de producción'),
    p('locationManager', 'Location Manager', 'Jefe de locaciones'),
    p('pa', 'Production Assistant', 'Asistente de producción')
  ] },
  { id: 'camera', kind: 'crew', label: { en: 'Camera', es: 'Cámara' }, positions: [
    p('dp', 'Director of Photography', 'Director de fotografía'),
    p('cameraOperator', 'Camera Operator', 'Operador de cámara'),
    p('ac1', '1st Assistant Camera', '1er asistente de cámara (foquista)'),
    p('ac2', '2nd Assistant Camera', '2do asistente de cámara'),
    p('dit', 'DIT', 'DIT'),
    p('stills', 'Still Photographer', 'Fotógrafo de fotofija')
  ] },
  { id: 'electric', kind: 'crew', label: { en: 'Lighting', es: 'Eléctricos' }, positions: [
    p('gaffer', 'Gaffer', 'Gaffer (jefe de eléctricos)'),
    p('bestBoyElectric', 'Best Boy Electric', 'Best boy eléctrico'),
    p('electrician', 'Electrician', 'Eléctrico')
  ] },
  { id: 'grip', kind: 'crew', label: { en: 'Grip', es: 'Grip' }, positions: [
    p('keyGrip', 'Key Grip', 'Key grip (jefe de grip)'),
    p('bestBoyGrip', 'Best Boy Grip', 'Best boy grip'),
    p('dollyGrip', 'Dolly Grip', 'Dolly grip'),
    p('grip', 'Grip', 'Grip')
  ] },
  { id: 'sound', kind: 'crew', label: { en: 'Sound', es: 'Sonido' }, positions: [
    p('soundMixer', 'Production Sound Mixer', 'Sonidista'),
    p('boom', 'Boom Operator', 'Microfonista (boom)')
  ] },
  { id: 'art', kind: 'crew', label: { en: 'Art', es: 'Arte' }, positions: [
    p('productionDesigner', 'Production Designer', 'Diseñador de producción'),
    p('artDirector', 'Art Director', 'Director de arte'),
    p('setDecorator', 'Set Decorator', 'Decorador de set'),
    p('props', 'Props Master', 'Utilero (jefe de utilería)'),
    p('setDresser', 'Set Dresser', 'Ambientador')
  ] },
  { id: 'wardrobe', kind: 'crew', label: { en: 'Wardrobe', es: 'Vestuario' }, positions: [
    p('costumeDesigner', 'Costume Designer', 'Diseñador de vestuario'),
    p('wardrobeSupervisor', 'Wardrobe Supervisor', 'Supervisor de vestuario'),
    p('wardrobeAssistant', 'Wardrobe Assistant', 'Asistente de vestuario')
  ] },
  { id: 'hairMakeup', kind: 'crew', label: { en: 'Hair and makeup', es: 'Maquillaje y peinado' }, positions: [
    p('keyMakeup', 'Key Makeup Artist', 'Jefe de maquillaje'),
    p('makeup', 'Makeup Artist', 'Maquillista'),
    p('hair', 'Hair Stylist', 'Peinador'),
    p('sfxMakeup', 'SFX Makeup Artist', 'Maquillista de efectos')
  ] },
  { id: 'casting', kind: 'crew', label: { en: 'Casting', es: 'Casting' }, positions: [
    p('castingDirector', 'Casting Director', 'Director de casting')
  ] },
  { id: 'post', kind: 'crew', label: { en: 'Post-production', es: 'Postproducción' }, positions: [
    p('editor', 'Editor', 'Editor (montajista)'),
    p('colorist', 'Colorist', 'Colorista'),
    p('soundDesigner', 'Sound Designer', 'Diseñador de sonido'),
    p('mixer', 'Re-recording Mixer', 'Mezclador de sonido'),
    p('vfx', 'VFX Supervisor', 'Supervisor de VFX'),
    p('composer', 'Composer', 'Compositor')
  ] },
  { id: 'support', kind: 'crew', label: { en: 'Set support', es: 'Apoyo en set' }, positions: [
    p('stunts', 'Stunt Coordinator', 'Coordinador de dobles'),
    p('catering', 'Catering', 'Catering'),
    p('driver', 'Driver', 'Conductor'),
    p('medic', 'Set Medic', 'Paramédico de set')
  ] },
  { id: 'cast', kind: 'cast', label: { en: 'Cast', es: 'Reparto' }, positions: [
    p('lead', 'Lead', 'Protagonista'),
    p('supporting', 'Supporting', 'Secundario'),
    p('dayPlayer', 'Day Player', 'Actor por día'),
    p('standIn', 'Stand-in', 'Doble de luces'),
    p('extras', 'Extras', 'Extras')
  ] }
];

export function langOf(language: string | undefined): Lang {
  return (language || '').toLowerCase().startsWith('es') ? 'es' : 'en';
}

const norm = (s: string) => s.trim().toLowerCase();

// Sort key so template positions follow call-sheet order; custom ones go after.
export function catalogOrder(deptIndex: number, posIndex: number): number {
  return deptIndex * 100 + posIndex;
}

export interface ResolvedTemplate {
  kind: 'crew' | 'cast';
  department: string;
  title: string;
  order: number;
  positionId: string;
}

export function resolveTemplate(positionId: string, lang: Lang): ResolvedTemplate | null {
  for (let d = 0; d < POSITION_CATALOG.length; d++) {
    const dept = POSITION_CATALOG[d];
    const i = dept.positions.findIndex(pos => pos.id === positionId);
    if (i >= 0) {
      return {
        kind: dept.kind,
        // Cast: the group (Lead, Supporting…) is the department; the character is typed in.
        department: dept.kind === 'cast' ? dept.positions[i].label[lang] : dept.label[lang],
        title: dept.kind === 'cast' ? '' : dept.positions[i].label[lang],
        order: catalogOrder(d, i),
        positionId
      };
    }
  }
  return null;
}

// How many times each catalog position is already on the project (title match in either
// language, within the same kind), so the board can tick them and show a count.
export function catalogCounts(positions: Array<{ kind?: string; title: string; department?: string }>): Map<string, number> {
  const counts = new Map<string, number>();
  POSITION_CATALOG.forEach(dept => {
    dept.positions.forEach(pos => {
      const names = [norm(pos.label.en), norm(pos.label.es)];
      const n = positions.filter(item => {
        if ((item.kind === 'cast') !== (dept.kind === 'cast')) return false;
        // Cast positions are grouped by department (Lead, Supporting…); crew by title.
        const value = norm(dept.kind === 'cast' ? item.department || '' : item.title);
        return names.includes(value);
      }).length;
      if (n) counts.set(pos.id, n);
    });
  });
  return counts;
}
