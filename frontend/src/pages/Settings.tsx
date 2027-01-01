import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  AI_PRESET_DEFAULTS,
  AiProviderMode,
  apiRequest,
  clearClientAiSettings,
  getClientAiSettings,
  saveClientAiSettings,
} from '../api/client';
import { ToleranceFields } from '../components/ToleranceFields';
import { ErrorNote, SavedNote, Tag } from '../components/ui';
import { formatMoney } from '../lib/format';
import { ApprovalRuleItem, ServerAiStatus, TeamMember, UserRole } from '../types';

type SettingsTab = 'ai' | 'organization' | 'rules' | 'team';

export const Settings: React.FC = () => {
  const { user, updateOrganization } = useAuth();
  const org = user?.organization;
  const isAdmin = user?.role === 'admin';

  const [activeTab, setActiveTab] = useState<SettingsTab>('ai');

  // 1. Client-side BYOK / Demo AI state
  const initialAi = getClientAiSettings();
  const [aiMode, setAiMode] = useState<AiProviderMode>(initialAi.mode);
  const [apiKey, setApiKey] = useState<string>(initialAi.apiKey);
  const [model, setModel] = useState<string>(initialAi.model);
  const [showKey, setShowKey] = useState(false);
  const [aiSavedMsg, setAiSavedMsg] = useState<string | null>(null);
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [serverAiStatus, setServerAiStatus] = useState<ServerAiStatus | null>(null);

  // 2. Org & Tolerances state
  const [orgName, setOrgName] = useState(org?.name || '');
  const [currency, setCurrency] = useState(org?.currency || 'USD');
  const [toleranceAmount, setToleranceAmount] = useState<number>(
    org?.settings?.tolerance_amount ?? 1.0
  );
  const [tolerancePct, setTolerancePct] = useState<number>(
    org?.settings?.tolerance_percentage ?? 1.0
  );
  const [isSavingOrg, setIsSavingOrg] = useState(false);
  const [orgSaveSuccess, setOrgSaveSuccess] = useState(false);
  const [orgError, setOrgError] = useState<string | null>(null);

  // 3. Custom Approval Rules state
  const [rules, setRules] = useState<ApprovalRuleItem[]>([]);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [newRule, setNewRule] = useState({
    name: '',
    minAmount: 0,
    maxAmount: '',
    requiredRole: 'approver' as 'approver' | 'admin',
    stepOrder: 1,
  });

  const [listError, setListError] = useState<string | null>(null);

  // 4. Team Members state
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [newMember, setNewMember] = useState({
    name: '',
    email: '',
    password: '',
    role: 'approver' as UserRole,
  });

  const loadRulesAndMembers = async () => {
    try {
      setListError(null);
      const [rulesRes, membersRes] = await Promise.all([
        apiRequest<{ rules: ApprovalRuleItem[] }>('/organization/approval-rules'),
        apiRequest<{ members: TeamMember[] }>('/organization/members'),
      ]);
      setRules(rulesRes.rules);
      setMembers(membersRes.members);
    } catch (err: any) {
      setListError(err.message || 'Failed to load the rules and the team');
    }
  };

  useEffect(() => {
    apiRequest<ServerAiStatus>('/ai/status')
      .then(setServerAiStatus)
      .catch(() => undefined);
    loadRulesAndMembers();
  }, []);

  useEffect(() => {
    if (org) {
      setOrgName(org.name || '');
      setCurrency(org.currency || 'USD');
      setToleranceAmount(org.settings?.tolerance_amount ?? 1.0);
      setTolerancePct(org.settings?.tolerance_percentage ?? 1.0);
    }
  }, [
    org?.id,
    org?.name,
    org?.currency,
    org?.settings?.tolerance_amount,
    org?.settings?.tolerance_percentage,
  ]);

  const isByokProvider = aiMode !== 'demo' && aiMode !== 'server_default';

  const handleSelectMode = (nextMode: AiProviderMode) => {
    setAiMode(nextMode);
    setTestResult(null);
    if (nextMode !== 'demo' && nextMode !== 'server_default') {
      setModel(AI_PRESET_DEFAULTS[nextMode].defaultModel);
    }
  };

  const handleSaveAiSettings = (e: React.FormEvent) => {
    e.preventDefault();
    saveClientAiSettings({
      mode: aiMode,
      apiKey: isByokProvider ? apiKey.trim() : '',
      model: isByokProvider ? model.trim() : '',
    });
    setAiSavedMsg('AI extraction preferences saved to your browser.');
    setTimeout(() => setAiSavedMsg(null), 3500);
  };

  const handleClearKey = () => {
    clearClientAiSettings();
    setAiMode('demo');
    setApiKey('');
    setModel('gemini-2.0-flash');
    setTestResult(null);
    setAiSavedMsg('API key cleared from browser storage. Reverted to Demo Mode.');
    setTimeout(() => setAiSavedMsg(null), 3500);
  };

  const handleTestKey = async () => {
    if (!isByokProvider || !apiKey.trim()) {
      setTestResult({ ok: false, message: 'Please enter an API key before testing.' });
      return;
    }
    setIsTestingKey(true);
    setTestResult(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        providerUsed: string;
        extractedInvoiceNumber: string;
        latencyMs: number;
      }>('/ai/test', {
        method: 'POST',
        body: JSON.stringify({
          providerPreset: aiMode,
          apiKey: apiKey.trim(),
          model: model.trim() || undefined,
        }),
      });
      saveClientAiSettings({
        mode: aiMode,
        apiKey: apiKey.trim(),
        model: model.trim(),
      });
      setTestResult({
        ok: true,
        message: `Connected (${res.providerUsed}) in ${res.latencyMs}ms & saved to browser — extracted test invoice ${res.extractedInvoiceNumber}.`,
      });
    } catch (err: any) {
      setTestResult({
        ok: false,
        message: err.message || 'Connection test failed. Check your API key and model name.',
      });
    } finally {
      setIsTestingKey(false);
    }
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setIsSavingOrg(true);
    setOrgSaveSuccess(false);
    setOrgError(null);
    try {
      await updateOrganization({
        name: orgName.trim() || org?.name,
        currency: currency.trim().toUpperCase() || org?.currency,
        settings: {
          tolerance_amount: Number(toleranceAmount),
          tolerance_percentage: Number(tolerancePct),
        },
      });
      setOrgSaveSuccess(true);
      setTimeout(() => setOrgSaveSuccess(false), 3000);
    } catch (err: any) {
      setOrgError(err.message || 'Failed to save organization settings.');
    } finally {
      setIsSavingOrg(false);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setRuleError(null);
    try {
      await apiRequest('/organization/approval-rules', {
        method: 'POST',
        body: JSON.stringify({
          name: newRule.name,
          minAmount: Number(newRule.minAmount) || 0,
          maxAmount: newRule.maxAmount.trim() === '' ? null : Number(newRule.maxAmount),
          requiredRole: newRule.requiredRole,
          stepOrder: Number(newRule.stepOrder) || 1,
          isActive: true,
        }),
      });
      setNewRule({ name: '', minAmount: 0, maxAmount: '', requiredRole: 'approver', stepOrder: 1 });
      loadRulesAndMembers();
    } catch (err: any) {
      setRuleError(err.message || 'Failed to create rule');
    }
  };

  const handleToggleRule = async (rule: ApprovalRuleItem) => {
    if (!isAdmin) return;
    try {
      await apiRequest(`/organization/approval-rules/${rule.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !rule.isActive }),
      });
      loadRulesAndMembers();
    } catch (err: any) {
      setRuleError(err.message || 'Failed to update rule');
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (!isAdmin) return;
    try {
      await apiRequest(`/organization/approval-rules/${ruleId}`, { method: 'DELETE' });
      loadRulesAndMembers();
    } catch (err: any) {
      setRuleError(err.message || 'Failed to delete rule');
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setMemberError(null);
    try {
      await apiRequest('/organization/members', {
        method: 'POST',
        body: JSON.stringify(newMember),
      });
      setNewMember({ name: '', email: '', password: '', role: 'approver' });
      loadRulesAndMembers();
    } catch (err: any) {
      setMemberError(err.message || 'Failed to add member');
    }
  };

  const handleChangeMemberRole = async (memberId: string, role: UserRole) => {
    if (!isAdmin) return;
    setMemberError(null);
    try {
      await apiRequest(`/organization/members/${memberId}`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      });
      loadRulesAndMembers();
    } catch (err: any) {
      setMemberError(err.message || 'Failed to change role');
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!isAdmin) return;
    setMemberError(null);
    try {
      await apiRequest(`/organization/members/${memberId}`, { method: 'DELETE' });
      loadRulesAndMembers();
    } catch (err: any) {
      setMemberError(err.message || 'Failed to remove member');
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'ai', label: 'Reading invoices' },
    { id: 'organization', label: 'Organization and limits' },
    { id: 'rules', label: 'Approval rules' },
    { id: 'team', label: 'Team' },
  ];

  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const handleTabKey = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const index = tabs.findIndex((t) => t.id === activeTab);
    const next = tabs[(index + step + tabs.length) % tabs.length];
    setActiveTab(next.id);
    tabRefs.current[next.id]?.focus();
  };

  const orgCurrency = org?.currency || 'USD';

  const modes: Array<{
    id: string;
    selected: boolean;
    onSelect: () => void;
    title: string;
    tag: string;
    text: string;
  }> = [
    {
      id: 'demo',
      selected: aiMode === 'demo',
      onSelect: () => handleSelectMode('demo'),
      title: 'Demo reader',
      tag: 'No key needed',
      text: 'Reads the samples and standard PDFs by fixed rules. Nothing to set up and nothing to pay.',
    },
    {
      id: 'byok',
      selected: isByokProvider,
      onSelect: () => handleSelectMode(isByokProvider ? aiMode : 'gemini'),
      title: 'Your own AI key',
      tag: 'PDFs and photos',
      text: 'Gemini, OpenAI, Groq, DeepSeek or OpenRouter reads real PDFs and scanned images.',
    },
    {
      id: 'server',
      selected: aiMode === 'server_default',
      onSelect: () => handleSelectMode('server_default'),
      title: 'This server’s setup',
      tag: serverAiStatus?.effectiveServerMode || 'env',
      text: 'Whatever the server’s .env file names, such as a local Ollama model or a team key.',
    },
  ];

  return (
    <div>
      <header className="px-5 pt-6 sm:px-8 sm:pt-8 lg:px-0 lg:pt-4">
        <h1 className="font-display text-[40px] font-bold leading-[0.95] sm:text-[56px]">
          AI and settings
        </h1>
        <p className="mt-2 max-w-[60ch] text-base">
          How invoices are read, how loose a fit may be, and who signs what.
        </p>
      </header>

      {/* Tabs: the open one is joined to the sheet below */}
      <div
        role="tablist"
        aria-label="Settings"
        onKeyDown={handleTabKey}
        className="mt-6 flex gap-[3px] overflow-x-auto px-3 pt-1 sm:px-8 lg:px-0"
      >
        {tabs.map((t) => {
          const isCurrent = activeTab === t.id;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              id={`tab-${t.id}`}
              role="tab"
              type="button"
              aria-selected={isCurrent}
              aria-controls="settings-panel"
              tabIndex={isCurrent ? 0 : -1}
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[48px] flex-none whitespace-nowrap px-4 text-[15px] font-bold transition-colors focus-visible:!-outline-offset-4 sm:px-5 ${
                isCurrent ? 'bg-white text-ink' : 'bg-[#d6d0e2] text-ink hover:bg-[#e3deed]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div
        id="settings-panel"
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
        className="mx-3 sm:mx-8 lg:mx-0"
      >
        {activeTab === 'ai' && (
          <form onSubmit={handleSaveAiSettings} className="sheet space-y-6">
            <div>
              <h2 className="h2">How invoices are read</h2>
              <p className="mt-2 max-w-[68ch] text-base text-ink-muted">
                Pick what turns a PDF or a photo into numbers that can be held against an order.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {modes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={m.selected}
                  onClick={m.onSelect}
                  className={`flex flex-col items-start gap-2 px-4 py-4 text-left transition-colors ${
                    m.selected
                      ? 'bg-bill text-ink'
                      : 'bg-white ring-2 ring-inset ring-rule hover:bg-bill-soft'
                  }`}
                >
                  <span className="text-lg font-bold leading-tight">{m.title}</span>
                  <span className="text-[15px] leading-snug">{m.text}</span>
                  <span className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-sm font-bold">
                    {m.tag}
                    {m.selected && <Tag tone="bg-ink text-white">Selected</Tag>}
                  </span>
                </button>
              ))}
            </div>

            {isByokProvider && (
              <div className="space-y-4 bg-ground p-4 sm:p-5">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="ai-provider">
                      Provider
                    </label>
                    <select
                      id="ai-provider"
                      value={aiMode}
                      onChange={(e) => handleSelectMode(e.target.value as AiProviderMode)}
                      className="field"
                    >
                      {Object.entries(AI_PRESET_DEFAULTS).map(([key, meta]) => (
                        <option key={key} value={key}>
                          {meta.label}
                        </option>
                      ))}
                    </select>
                    <p className="hint">{AI_PRESET_DEFAULTS[aiMode].docsHint}</p>
                  </div>
                  <div>
                    <label className="label" htmlFor="ai-model">
                      Model
                    </label>
                    <input
                      id="ai-model"
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder={AI_PRESET_DEFAULTS[aiMode].defaultModel}
                      className="field"
                    />
                  </div>
                </div>

                <div>
                  <label className="label" htmlFor="ai-key">
                    API key
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <div className="relative min-w-0 flex-1 basis-56">
                      <input
                        id="ai-key"
                        type={showKey ? 'text' : 'password'}
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={AI_PRESET_DEFAULTS[aiMode].placeholderKey}
                        autoComplete="off"
                        spellCheck={false}
                        aria-describedby="ai-key-hint"
                        className="field pr-12"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey(!showKey)}
                        aria-label={showKey ? 'Hide the key' : 'Show the key'}
                        className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center text-ink-muted hover:text-ink"
                      >
                        {showKey ? (
                          <EyeOff className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-5 w-5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleTestKey}
                      disabled={isTestingKey || !apiKey.trim()}
                      className="btn btn-plain"
                    >
                      {isTestingKey ? 'Testing…' : 'Test and save key'}
                    </button>
                  </div>
                  <p id="ai-key-hint" className="hint">
                    The key stays in this browser. It is sent along with each invoice you read and
                    is never saved on the server.
                  </p>
                </div>

                {testResult &&
                  (testResult.ok ? (
                    <p role="status" className="bg-order-soft px-4 py-3 text-[15px] text-order">
                      {testResult.message}
                    </p>
                  ) : (
                    <ErrorNote>{testResult.message}</ErrorNote>
                  ))}
              </div>
            )}

            {aiMode === 'server_default' && serverAiStatus && (
              <p className="bg-ground px-4 py-3 text-base">
                This server uses <strong>{serverAiStatus.effectiveServerMode}</strong>, model{' '}
                <strong className="break-words">{serverAiStatus.serverModel}</strong>.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className="btn btn-primary">
                Save choice
              </button>
              {(apiKey || aiMode !== 'demo') && (
                <button type="button" onClick={handleClearKey} className="btn btn-plain">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Clear key and go back to demo
                </button>
              )}
              {aiSavedMsg && <SavedNote>{aiSavedMsg}</SavedNote>}
            </div>
          </form>
        )}

        {activeTab === 'organization' && (
          <form onSubmit={handleSaveOrg} className="sheet space-y-6">
            <h2 className="h2">Organization and limits</h2>

            {orgError && <ErrorNote>{orgError}</ErrorNote>}

            <div className="grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
              <div>
                <label className="label" htmlFor="org-name">
                  Organization name
                </label>
                <input
                  id="org-name"
                  type="text"
                  disabled={!isAdmin}
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="field"
                />
              </div>
              <div>
                <label className="label" htmlFor="org-currency">
                  Currency code
                </label>
                <input
                  id="org-currency"
                  type="text"
                  minLength={3}
                  maxLength={3}
                  required
                  disabled={!isAdmin}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  className="field uppercase"
                />
              </div>
            </div>

            <div className="max-w-3xl">
              <h3 className="text-lg font-bold">How loose a fit is allowed</h3>
              <div className="mt-3">
                <ToleranceFields
                  idPrefix="org-tolerance"
                  currency={currency}
                  amount={toleranceAmount}
                  percentage={tolerancePct}
                  disabled={!isAdmin}
                  onAmount={setToleranceAmount}
                  onPercentage={setTolerancePct}
                />
              </div>
            </div>

            <div className="max-w-3xl bg-ground px-4 py-3">
              <h3 className="text-[15px] font-bold">Organization ID for the inbound email webhook</h3>
              <code className="mt-1 block select-all break-all font-mono text-sm">{org?.id}</code>
            </div>

            {isAdmin ? (
              <div className="flex flex-wrap items-center gap-4">
                <button type="submit" disabled={isSavingOrg} className="btn btn-primary">
                  {isSavingOrg ? 'Saving…' : 'Save organization'}
                </button>
                {orgSaveSuccess && <SavedNote>Organization saved</SavedNote>}
              </div>
            ) : (
              <p className="text-[15px] text-ink-muted">Only an admin can change these.</p>
            )}
          </form>
        )}

        {activeTab === 'rules' && (
          <div className="sheet space-y-6">
            <div>
              <h2 className="h2">Approval rules</h2>
              <p className="mt-2 max-w-[68ch] text-base text-ink-muted">
                The total decides who signs. When several rules cover an amount, they are signed in
                step order.
              </p>
            </div>

            {listError && <ErrorNote onRetry={loadRulesAndMembers}>{listError}</ErrorNote>}
            {ruleError && <ErrorNote>{ruleError}</ErrorNote>}
            {!listError && rules.length === 0 && (
              <p className="bg-ground px-4 py-3 text-base">
                No rules yet. Two standard ones are added when the first invoice comes in.
              </p>
            )}

            {rules.length > 0 && (
              <table role="table" className="tbl tbl-slips tbl-on-sheet">
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col">Step</th>
                    <th scope="col">Rule</th>
                    <th scope="col">Invoice total</th>
                    <th scope="col">Signed by</th>
                    <th scope="col">On or off</th>
                    {isAdmin && (
                      <th scope="col">
                        <span className="sr-only">Delete</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {rules.map((r) => (
                    <tr role="row" key={r.id}>
                      <td role="cell" className="num font-bold max-lg:!hidden">
                        {r.stepOrder}
                      </td>
                      <td role="cell" className="font-bold max-lg:order-1">
                        <span className="lg:hidden">Step {r.stepOrder}. </span>
                        {r.name}
                      </td>
                      <td role="cell" className="slip-wide num max-lg:order-3">
                        {r.maxAmount != null
                          ? `${formatMoney(r.minAmount, orgCurrency)} to ${formatMoney(
                              r.maxAmount,
                              orgCurrency
                            )}`
                          : `${formatMoney(r.minAmount, orgCurrency)} and up`}
                      </td>
                      <td role="cell" className="self-center max-lg:order-4">
                        <span className="text-ink-muted lg:hidden">Signed by </span>
                        <span className="font-bold capitalize">{r.requiredRole}</span>
                      </td>
                      <td role="cell" className="max-lg:order-5 max-lg:text-right">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={r.isActive}
                          aria-label={`${r.name} is in use`}
                          disabled={!isAdmin}
                          onClick={() => handleToggleRule(r)}
                          className={`btn btn-sm disabled:opacity-100 ${
                            r.isActive
                              ? 'bg-order text-white enabled:hover:bg-[#08443c]'
                              : 'border-2 border-rule bg-white text-ink-muted enabled:hover:bg-ground'
                          }`}
                        >
                          {r.isActive ? 'On' : 'Paused'}
                        </button>
                      </td>
                      {isAdmin && (
                        <td role="cell" className="text-right max-lg:order-2">
                          <button
                            type="button"
                            onClick={() => handleDeleteRule(r.id)}
                            className="btn-icon"
                            aria-label={`Delete the rule ${r.name}`}
                            title="Delete rule"
                          >
                            <Trash2 className="h-5 w-5" aria-hidden="true" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {isAdmin && (
              <form onSubmit={handleCreateRule} className="border-t-2 border-ground pt-5">
                <h3 className="text-lg font-bold">Add a rule</h3>
                <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_90px]">
                  <div className="col-span-2 lg:col-span-1">
                    <label className="label" htmlFor="rule-name">
                      Name
                    </label>
                    <input
                      id="rule-name"
                      type="text"
                      required
                      placeholder="CFO sign-off"
                      value={newRule.name}
                      onChange={(e) => setNewRule({ ...newRule, name: e.target.value })}
                      className="field"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="rule-min">
                      From
                    </label>
                    <input
                      id="rule-min"
                      type="number"
                      min="0"
                      step="0.01"
                      value={newRule.minAmount}
                      onChange={(e) =>
                        setNewRule({ ...newRule, minAmount: parseFloat(e.target.value) || 0 })
                      }
                      className="field num"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="rule-max">
                      Up to
                    </label>
                    <input
                      id="rule-max"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="No limit"
                      value={newRule.maxAmount}
                      onChange={(e) => setNewRule({ ...newRule, maxAmount: e.target.value })}
                      className="field num"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="rule-role">
                      Signed by
                    </label>
                    <select
                      id="rule-role"
                      value={newRule.requiredRole}
                      onChange={(e) =>
                        setNewRule({
                          ...newRule,
                          requiredRole: e.target.value as 'approver' | 'admin',
                        })
                      }
                      className="field"
                    >
                      <option value="approver">Approver</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="rule-step">
                      Step
                    </label>
                    <input
                      id="rule-step"
                      type="number"
                      min="1"
                      max="10"
                      value={newRule.stepOrder}
                      onChange={(e) =>
                        setNewRule({ ...newRule, stepOrder: parseInt(e.target.value, 10) || 1 })
                      }
                      className="field num"
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary mt-4">
                  <Plus className="h-5 w-5" aria-hidden="true" />
                  Add rule
                </button>
              </form>
            )}
          </div>
        )}

        {activeTab === 'team' && (
          <div className="sheet space-y-6">
            <div>
              <h2 className="h2">Team</h2>
              <p className="mt-2 max-w-[68ch] text-base text-ink-muted">
                Members add and correct invoices, approvers sign off, and admins do both and run
                these settings.
              </p>
            </div>

            {listError && <ErrorNote onRetry={loadRulesAndMembers}>{listError}</ErrorNote>}
            {memberError && <ErrorNote>{memberError}</ErrorNote>}

            {members.length > 0 && (
              <table role="table" className="tbl tbl-slips tbl-on-sheet">
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col">Name</th>
                    <th scope="col">Email</th>
                    <th scope="col">Role</th>
                    {isAdmin && (
                      <th scope="col">
                        <span className="sr-only">Remove</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {members.map((m) => (
                    <tr role="row" key={m.id}>
                      <td role="cell" className="font-bold max-lg:order-1">
                        {m.name}
                        {m.id === user?.id && (
                          <span className="font-normal text-ink-muted"> (you)</span>
                        )}
                      </td>
                      <td role="cell" className="slip-wide break-all max-lg:order-3">
                        {m.email}
                      </td>
                      <td role="cell" className="slip-wide max-lg:order-4">
                        {isAdmin && m.id !== user?.id ? (
                          <select
                            aria-label={`Role of ${m.name}`}
                            value={m.role}
                            onChange={(e) => handleChangeMemberRole(m.id, e.target.value as UserRole)}
                            className="field !w-40"
                          >
                            <option value="member">Member</option>
                            <option value="approver">Approver</option>
                            <option value="admin">Admin</option>
                          </select>
                        ) : (
                          <span className="capitalize">{m.role}</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td role="cell" className="text-right max-lg:order-2">
                          {m.id !== user?.id && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(m.id)}
                              className="btn-icon"
                              aria-label={`Remove ${m.name}`}
                              title="Remove member"
                            >
                              <Trash2 className="h-5 w-5" aria-hidden="true" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {isAdmin && (
              <form onSubmit={handleAddMember} className="border-t-2 border-ground pt-5">
                <h3 className="text-lg font-bold">Add someone</h3>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="label" htmlFor="member-name">
                      Full name
                    </label>
                    <input
                      id="member-name"
                      type="text"
                      required
                      value={newMember.name}
                      onChange={(e) => setNewMember({ ...newMember, name: e.target.value })}
                      className="field"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="member-email">
                      Email
                    </label>
                    <input
                      id="member-email"
                      type="email"
                      required
                      autoComplete="off"
                      value={newMember.email}
                      onChange={(e) => setNewMember({ ...newMember, email: e.target.value })}
                      className="field"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="member-password">
                      First password
                    </label>
                    <input
                      id="member-password"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      value={newMember.password}
                      onChange={(e) => setNewMember({ ...newMember, password: e.target.value })}
                      className="field"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="member-role">
                      Role
                    </label>
                    <select
                      id="member-role"
                      value={newMember.role}
                      onChange={(e) =>
                        setNewMember({ ...newMember, role: e.target.value as UserRole })
                      }
                      className="field"
                    >
                      <option value="approver">Approver</option>
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                </div>
                <button type="submit" className="btn btn-primary mt-4">
                  <Plus className="h-5 w-5" aria-hidden="true" />
                  Add to the team
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
