import React from 'react';

// One row of radio buttons drawn as print stamps. scale: [{ value, label }].
export default function RatingScale({ name, legend, scale, value, onChange, disabled = false }) {
  return (
    <fieldset className="min-w-0" disabled={disabled}>
      <legend className="text-sm font-sans text-[#111111] break-words mb-2">{legend}</legend>
      <div className={`grid gap-1.5 ${scale.length > 3 ? 'grid-cols-5' : 'grid-cols-3'}`}>
        {scale.map((option) => {
          const id = `${name}-${option.value}`;
          const checked = value === option.value;
          return (
            <label
              key={option.value}
              htmlFor={id}
              className={`flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 border-2 border-[#111111] rounded-[2px] cursor-pointer text-center has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#102D69] ${
                checked ? 'bg-[#102D69] text-[#F6F2EB] shadow-print-sm' : 'bg-[#F6F2EB] text-[#111111] hover:bg-[#F5B700]'
              }`}
            >
              <input
                id={id}
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="sr-only"
                required
              />
              <span className="font-heading text-xl font-bold leading-none">{option.value}</span>
              <span className="font-tech text-[9px] sm:text-[10px] font-bold uppercase tracking-wide leading-tight">{option.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
