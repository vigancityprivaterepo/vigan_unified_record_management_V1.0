import { useEffect, useState } from 'react';
import { api, type PersonCore } from '@/lib/api';
import { invalidProps, type FieldErrors } from '@/lib/fieldErrors';

// Last/first/middle name and birthdate are always collected -- every
// module's intake, no matter which office -- since resolvePerson() needs
// all four to match/dedupe against the shared Citizen registry. Sex,
// civil status, street, and barangay are the part of this same block a
// module can opt out of (see OfficeModule.collectSex etc.); `show`
// defaults every one of them on so a caller that doesn't pass it still
// gets the original all-fields behavior.
export function PersonCoreFields({
  value,
  onChange,
  show,
  errors,
}: {
  value: PersonCore;
  onChange: (patch: Partial<PersonCore>) => void;
  show?: { sex?: boolean; civilStatus?: boolean; street?: boolean; barangay?: boolean };
  // Answers the server rejected, shown under their fields.
  errors?: FieldErrors;
}) {
  const msg = (k: string) => errors?.[k] ? <span className="invalid-feedback d-block" id={`${k}-error`}>{errors[k]}</span> : null;
  const [barangays, setBarangays] = useState<Array<{ code: string; name: string }>>([]);
  const [barangayError, setBarangayError] = useState(false);

  const showSex = show?.sex ?? true;
  const showCivilStatus = show?.civilStatus ?? true;
  const showStreet = show?.street ?? true;
  const showBarangay = show?.barangay ?? true;

  useEffect(() => {
    if (!showBarangay) return;
    setBarangayError(false);
    api.barangays().then(setBarangays).catch(() => {
      setBarangays([]);
      setBarangayError(true);
    });
  }, [showBarangay]);

  return (
    <div className="form-grid">
      <div className="form-group">
        <label className="field-label" htmlFor="lname">
          Last name
        </label>
        <input
          id="lname" {...invalidProps(errors, 'lname', 'lname')}
          className="form-control"
          required
          value={value.lname}
          onChange={(e) => onChange({ lname: e.target.value })}
        />
          {msg('lname')}
      </div>
      <div className="form-group">
        <label className="field-label" htmlFor="fname">
          First name
        </label>
        <input
          id="fname" {...invalidProps(errors, 'fname', 'fname')}
          className="form-control"
          required
          value={value.fname}
          onChange={(e) => onChange({ fname: e.target.value })}
        />
          {msg('fname')}
      </div>
      <div className="form-group">
        <label className="field-label" htmlFor="mname">
          Middle name
        </label>
        <input
          id="mname" {...invalidProps(errors, 'mname', 'mname')}
          className="form-control"
          value={value.mname ?? ''}
          onChange={(e) => onChange({ mname: e.target.value })}
        />
          {msg('mname')}
      </div>

      <div className="form-group">
        <label className="field-label" htmlFor="bdate">
          Birthdate
        </label>
        <input
          id="bdate" {...invalidProps(errors, 'bdate', 'bdate')}
          type="date"
          className="form-control"
          required
          value={value.bdate}
          onChange={(e) => onChange({ bdate: e.target.value })}
        />
          {msg('bdate')}
      </div>
      {showSex && (
        <div className="form-group">
          <label className="field-label" htmlFor="sex">
            Sex
          </label>
          <select id="sex" {...invalidProps(errors, 'sex', 'sex')} className="form-control" value={value.sex ?? ''} onChange={(e) => onChange({ sex: e.target.value })}>
            <option value="" disabled>
              Select
            </option>
            <option value="M">Male</option>
            <option value="F">Female</option>
          </select>
          {msg('sex')}
        </div>
      )}
      {showCivilStatus && (
        <div className="form-group">
          <label className="field-label" htmlFor="civilStatus">
            Civil status
          </label>
          <input
            id="civilStatus" {...invalidProps(errors, 'civilStatus', 'civilStatus')}
            className="form-control"
            value={value.civilStatus ?? ''}
            onChange={(e) => onChange({ civilStatus: e.target.value })}
          />
          {msg('civilStatus')}
        </div>
      )}

      {showStreet && (
        <div className="form-group">
          <label className="field-label" htmlFor="street">
            Street
          </label>
          <input
            id="street" {...invalidProps(errors, 'street', 'street')}
            className="form-control"
            value={value.street ?? ''}
            onChange={(e) => onChange({ street: e.target.value })}
          />
          {msg('street')}
        </div>
      )}
      {showBarangay && (
        <div className="form-group">
          <label className="field-label" htmlFor="brgyCode">
            Barangay
          </label>
          <select
            id="brgyCode" {...invalidProps(errors, 'brgyCode', 'brgyCode')}
            className="form-control"
            value={value.brgyCode ?? ''}
            onChange={(e) => onChange({ brgyCode: e.target.value })}
          >
            <option value="" disabled>
              Select barangay
            </option>
            {barangays.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))}
          </select>
          {msg('brgyCode')}
          {barangayError && <span className="invalid-feedback d-block">Couldn't load the barangay list. Reload the page to try again.</span>}
        </div>
      )}
    </div>
  );
}
