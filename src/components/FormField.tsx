import { useState } from 'react';
import type { ComponentProps } from 'react';
import { Eye, EyeOff } from 'lucide-react';

type FormFieldProps = ComponentProps<'input'> & { label: string; id: string };

export function FormField({ label, id, type, ...props }: FormFieldProps) {
  const [visible, setVisible] = useState(false);
  const password = type === 'password';
  return <div className="form-field">
    <label htmlFor={id}>{label}</label>
    {password ? <div className="form-field__password">
      <input id={id} type={visible ? 'text' : 'password'} {...props} />
      <button type="button" className="form-field__visibility" aria-label={visible ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`} aria-pressed={visible} aria-controls={id} onClick={() => setVisible(current => !current)}>
        {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
      </button>
    </div> : <input id={id} type={type} {...props} />}
  </div>;
}
