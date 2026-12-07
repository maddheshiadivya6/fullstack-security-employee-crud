import { useState } from 'react'
import axios from 'axios'
import { LogOut, Pencil, RefreshCw, Save, Trash2, X } from 'lucide-react'
import './styles.css'

const emptyEmployee = { name: '', role: '', age: '', salary: '' }

function App() {
  const [authorization, setAuthorization] = useState('')
  const [employees, setEmployees] = useState([])
  const [form, setForm] = useState(emptyEmployee)
  const [editId, setEditId] = useState(null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function request(method, path, data, token = authorization) {
    const response = await axios({
      url: `/api${path}`,
      method,
      data,
      headers: { Authorization: token },
      timeout: 10000,
      adapter: 'fetch',
      fetchOptions: { credentials: 'omit', cache: 'no-store' },
    })
    return response.status === 204 ? null : response.data
  }

  function logout() {
    setAuthorization('')
    setEmployees([])
    setForm(emptyEmployee)
    setEditId(null)
    setQuery('')
    setError('')
  }

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (failure) {
      if (failure.response?.status === 401) logout()
      const detail = failure.response?.data?.detail
      setError(typeof detail === 'string' ? detail : 'Request failed. Check your input or try again.')
    } finally {
      setBusy(false)
    }
  }

  function signIn(event) {
    event.preventDefault()
    const login = new FormData(event.currentTarget)
    run(async () => {
      const bytes = new TextEncoder().encode(`${login.get('username')}:${login.get('password')}`)
      const token = `Basic ${btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))}`
      const data = await request('GET', '/employees', undefined, token)
      setEmployees(data)
      setAuthorization(token)
    })
  }

  function refresh() {
    run(async () => setEmployees(await request('GET', '/employees')))
  }

  function editEmployee(employee) {
    setEditId(employee.id)
    setForm({ name: employee.name, role: employee.role, age: employee.age ?? '', salary: employee.salary ?? '' })
    setError('')
  }

  function changeEmployee(event) {
    setForm({ ...form, [event.target.name]: event.target.value })
  }

  function saveEmployee(event) {
    event.preventDefault()
    run(async () => {
      const data = { ...form, name: form.name.trim(), role: form.role.trim(), age: Number(form.age), salary: String(form.salary) }
      const saved = await request(editId === null ? 'POST' : 'PUT', editId === null ? '/employees' : `/employees/${editId}`, data)
      setEmployees((current) => editId === null ? [...current, saved] : current.map((employee) => employee.id === saved.id ? saved : employee))
      setForm(emptyEmployee)
      setEditId(null)
    })
  }

  function deleteEmployee(employee) {
    if (!window.confirm(`Delete ${employee.name}?`)) return
    run(async () => {
      await request('DELETE', `/employees/${employee.id}`)
      setEmployees((current) => current.filter((item) => item.id !== employee.id))
      if (editId === employee.id) {
        setEditId(null)
        setForm(emptyEmployee)
      }
    })
  }

  const search = query.trim().toLowerCase()
  const visible = employees.filter((employee) => [
    employee.name, employee.role, String(employee.id),
    `ID ${employee.id}`, `ID ${String(employee.id).padStart(3, '0')}`,
  ].some((value) => value.toLowerCase().includes(search)))

  if (!authorization) return (
    <main className="login">
      <img className="office-image" src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=800&q=80" alt="Shared office" />
      <h1>Employee Login</h1>
      <form onSubmit={signIn} noValidate>
        <label>Username<input name="username" autoComplete="username" disabled={busy} /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" disabled={busy} /></label>
        <button disabled={busy}>{busy ? 'Please wait...' : 'Login'}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  )

  return (
    <main className="app">
      <header><h1>Employees</h1><button onClick={logout} disabled={busy}><LogOut size={16} />Logout</button></header>
      {error && <p className="error" role="alert">{error}</p>}
      <h2>{editId === null ? 'Add employee' : 'Edit employee'}</h2>
      <form className="employee-form" onSubmit={saveEmployee} noValidate>
        <label>Name<input name="name" value={form.name} onChange={changeEmployee} disabled={busy} /></label>
        <label>Role<input name="role" value={form.role} onChange={changeEmployee} disabled={busy} /></label>
        <label>Age<input name="age" type="number" value={form.age} onChange={changeEmployee} disabled={busy} /></label>
        <label>Salary<input name="salary" type="number" value={form.salary} onChange={changeEmployee} disabled={busy} /></label>
        <div className="form-actions">
          <button disabled={busy}><Save size={16} />{busy ? 'Please wait...' : 'Save'}</button>
          {editId !== null && <button type="button" className="secondary" disabled={busy} onClick={() => { setEditId(null); setForm(emptyEmployee); setError('') }}><X size={16} />Cancel</button>}
        </div>
      </form>
      <div className="toolbar">
        <input aria-label="Search employees" placeholder="Search name, role or ID" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button title="Refresh employees" aria-label="Refresh employees" onClick={refresh} disabled={busy}><RefreshCw size={16} /></button>
      </div>
      <div className="table-scroll">
        <table>
          <thead><tr><th>ID</th><th>Name</th><th>Role</th><th>Age</th><th>Salary</th><th>Actions</th></tr></thead>
          <tbody>
            {visible.map((employee) => (
              <tr key={employee.id}>
                <td>{String(employee.id).padStart(3, '0')}</td>
                <td>{employee.name}</td><td>{employee.role}</td><td>{employee.age ?? '-'}</td><td>{employee.salary ?? '-'}</td>
                <td className="row-actions">
                  <button title={`Edit ${employee.name}`} aria-label={`Edit ${employee.name}`} onClick={() => editEmployee(employee)} disabled={busy}><Pencil size={16} /></button>
                  <button className="danger" title={`Delete ${employee.name}`} aria-label={`Delete ${employee.name}`} onClick={() => deleteEmployee(employee)} disabled={busy}><Trash2 size={16} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!visible.length && <p>No employees found.</p>}
    </main>
  )
}

export default App
