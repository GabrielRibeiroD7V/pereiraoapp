import { useId } from 'react';
import { FormField } from '../components/FormField';
import { CitySelect } from '../locations/CitySelect';
import type { ProfessionalCatalog } from '../professional/types';
import { addressCountry, addressRegion } from './model';
import type { Location } from './model';

const addressFields = [
  ['street', 'Rua ou avenida', 160], ['number', 'Número', 20],
  ['neighborhood', 'Bairro', 100], ['complement', 'Complemento (opcional)', 120],
] as const;

export function AttendanceFields({ location, catalog, onChange }: {
  location: Location;
  catalog: ProfessionalCatalog;
  onChange: (location: Location) => void;
}) {
  const id = useId();
  const city = catalog.cities.find(item => item.id === location.city_id);
  const country = addressCountry(city?.state_code);
  const department = city?.state_code === 'PY' ? addressRegion(city.state_code, city.id) : '';
  const postalLength = city?.state_code === 'PY' ? 6 : 8;
  const fixed = location.mode !== 'home';
  const mobile = location.mode !== 'physical';
  const hasAddress = !!(location.postal_code || location.street || location.number || location.neighborhood || location.complement || location.city_id);
  function changeAddress(patch: Partial<Location>) {
    onChange({ ...location, ...patch, public_address: false });
  }
  return <div className="attendance-fields">
    <label className="presence-consent"><input type="checkbox" checked={fixed} disabled={fixed && !mobile}
      onChange={event => onChange({ ...location, mode: event.target.checked ? 'both' : 'home', public_address: false })} />
      Atendo em um local fixo
    </label>
    <label className="presence-consent"><input type="checkbox" checked={mobile} disabled={mobile && !fixed}
      onChange={event => onChange({ ...location, mode: event.target.checked ? 'both' : 'physical' })} />
      Atendo no endereço do cliente
    </label>
    {fixed && <div className="attendance-fields__address">
      <CitySelect id={`${id}-city`} label="Cidade do local de atendimento" cities={catalog.cities.map(item => ({ ...item, stateCode: item.state_code }))}
        value={location.city_id} onChange={city_id => changeAddress({ city_id })} />
      {country && <p className="field-help">País {country}{department && ` · Departamento ${department}`}</p>}
      <FormField id={`${id}-postal-code`} label={postalLength === 6 ? 'Código postal' : 'CEP'}
        value={location.postal_code} inputMode="numeric" onChange={event => changeAddress({ postal_code: event.target.value.replace(/\D/g, '').slice(0, postalLength) })} />
      {addressFields.map(([key, label, maxLength]) => <FormField key={key} id={`${id}-${key}`} label={label}
        maxLength={maxLength} value={location[key]} onChange={event => changeAddress({ [key]: event.target.value })} />)}
      <label className="presence-consent"><input type="checkbox" checked={location.public_address} aria-describedby={`${id}-consent-help`}
        onChange={event => onChange({ ...location, public_address: event.target.checked })} />
        Exibir meu endereço de atendimento no perfil público
      </label>
      <p className="field-help" id={`${id}-consent-help`}>Seu endereço ficará visível para que clientes possam encontrar seu local de atendimento. Ative somente se desejar receber clientes nesse endereço.</p>
    </div>}
    {hasAddress && <button type="button" className="button button--secondary attendance-fields__clear"
      onClick={() => changeAddress({ postal_code: '', street: '', number: '', neighborhood: '', complement: '', city_id: '' })}>Limpar endereço</button>}
  </div>;
}
