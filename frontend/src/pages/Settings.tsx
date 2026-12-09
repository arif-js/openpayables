import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  AI_PRESET_DEFAULTS,
  AiProviderMode,
  apiRequest,
  clearClientAiSettings,
  getClientAiSettings,
  saveClientAiSettings,
} from '../api/client';
import { ApprovalRuleItem, ServerAiStatus, TeamMember, UserRole } from '../types';
import {
  Sparkles,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Trash2,
  Zap,
  Server,
  Settings2,
  Save,
  Users,
  GitBranch,
  Plus,
} from 'lucide-react';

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
      const [rulesRes, membersRes] = await Promise.all([
        apiRequest<{ rules: ApprovalRuleItem[] }>('/organization/approval-rules'),
        apiRequest<{ members: TeamMember[] }>('/organization/members'),
      ]);
      setRules(rulesRes.rules);
      setMembers(membersRes.members);
    } catch {
      // ignore initial error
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

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<any> }> = [
    { id: 'ai', label: 'AI & BYOK Key', icon: Sparkles },
    { id: 'organization', label: 'Matching Tolerances', icon: Settings2 },
    { id: 'rules', label: 'Approval Rules', icon: GitBranch },
    { id: 'team', label: 'Team & Roles', icon: Users },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Workspace &amp; AI Settings</h1>
        <p className="text-sm text-slate-500 mt-1">
          Configure AI extraction (Demo Mode, BYOK, or Self-Hosted Ollama), PO tolerances, approval tiers, and team roles.
        </p>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          const isCurrent = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                isCurrent
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: AI Provider & BYOK Configuration */}
      {activeTab === 'ai' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
          <div className="flex items-center space-x-2.5 pb-4 border-b border-slate-100">
            <Sparkles className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Invoice AI Extraction Engine (Demo or BYOK)
              </h2>
              <p className="text-xs text-slate-500">
                Supports PDF OCR text extraction and Multimodal Vision OCR for scanned PNG/JPG/WEBP invoices.
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200 flex items-start space-x-3 text-xs text-emerald-900">
            <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Browser-Only Key Storage:</span> Your API key is stored only in your browser&apos;s{' '}
              <code className="bg-emerald-100 px-1 py-0.5 rounded font-mono text-[11px]">
                localStorage
              </code>{' '}
              and transmitted over HTTPS per extraction request. It is{' '}
              <span className="font-semibold">never saved to the server database</span>.
            </div>
          </div>

          <form onSubmit={handleSaveAiSettings} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => handleSelectMode('demo')}
                className={`p-4 rounded-xl border text-left transition-all ${
                  aiMode === 'demo'
                    ? 'border-emerald-600 bg-emerald-50/50 ring-1 ring-emerald-600'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 flex items-center space-x-1">
                    <Zap className="w-3.5 h-3.5" />
                    <span>Instant Demo Mode</span>
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                    No Key Needed
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Deterministic heuristic parser for trying sample &amp; standard PDFs with zero setup or API costs.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleSelectMode(isByokProvider ? aiMode : 'gemini')}
                className={`p-4 rounded-xl border text-left transition-all ${
                  isByokProvider
                    ? 'border-emerald-600 bg-emerald-50/50 ring-1 ring-emerald-600'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center space-x-1">
                    <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Bring Your Own Key</span>
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                    PDF + Vision
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Use your own Gemini, OpenAI, Groq, DeepSeek, or OpenRouter API key to extract real PDFs &amp; images.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleSelectMode('server_default')}
                className={`p-4 rounded-xl border text-left transition-all ${
                  aiMode === 'server_default'
                    ? 'border-emerald-600 bg-emerald-50/50 ring-1 ring-emerald-600'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center space-x-1">
                    <Server className="w-3.5 h-3.5 text-slate-600" />
                    <span>Self-Hosted Server</span>
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {serverAiStatus?.effectiveServerMode || 'env'}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Use the backend&apos;s <code className="font-mono text-[11px]">.env</code> provider (local Ollama or team API key).
                </p>
              </button>
            </div>

            {isByokProvider && (
              <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                      AI Provider
                    </label>
                    <select
                      value={aiMode}
                      onChange={(e) => handleSelectMode(e.target.value as AiProviderMode)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                    >
                      {Object.entries(AI_PRESET_DEFAULTS).map(([key, meta]) => (
                        <option key={key} value={key}>
                          {meta.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {AI_PRESET_DEFAULTS[aiMode].docsHint}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                      Model Name
                    </label>
                    <input
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder={AI_PRESET_DEFAULTS[aiMode].defaultModel}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Your API Key
                  </label>
                  <div className="flex items-center space-x-2">
                    <div className="relative flex-1">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={AI_PRESET_DEFAULTS[aiMode].placeholderKey}
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full pl-3 pr-10 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey(!showKey)}
                        className="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-600"
                      >
                        {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleTestKey}
                      disabled={isTestingKey || !apiKey.trim()}
                      className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {isTestingKey ? 'Testing...' : 'Test Key'}
                    </button>
                  </div>
                </div>

                {testResult && (
                  <div
                    className={`p-3 rounded-lg border text-xs flex items-start space-x-2 ${
                      testResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                    )}
                    <span>{testResult.message}</span>
                  </div>
                )}
              </div>
            )}

            {aiMode === 'server_default' && serverAiStatus && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                <div>
                  <span className="font-semibold">Detected Server Default:</span>{' '}
                  <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-slate-200">
                    {serverAiStatus.effectiveServerMode} ({serverAiStatus.serverModel})
                  </code>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center space-x-3">
                <button
                  type="submit"
                  className="inline-flex items-center space-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save AI Preferences</span>
                </button>

                {(apiKey || aiMode !== 'demo') && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="inline-flex items-center space-x-1 px-3 py-2 border border-slate-300 hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-slate-600 text-xs font-semibold rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Key &amp; Reset to Demo</span>
                  </button>
                )}
              </div>

              {aiSavedMsg && (
                <span className="text-xs font-semibold text-emerald-700 flex items-center space-x-1">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{aiSavedMsg}</span>
                </span>
              )}
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: Organization & Matching Tolerances */}
      {activeTab === 'organization' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
          <div>
            <div className="flex items-center space-x-2.5 mb-1">
              <Settings2 className="w-5 h-5 text-emerald-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Organization &amp; Matching Tolerances
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Configure your organization identity, base currency, and 2-way/3-way PO variance thresholds.
            </p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Organization ID (for Inbound Email Webhook):</span>{' '}
            <code className="font-mono bg-white px-2 py-0.5 rounded border border-slate-200 select-all">
              {org?.id}
            </code>
          </div>

          <form onSubmit={handleSaveOrg} className="space-y-4 max-w-2xl">
            {orgError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {orgError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Organization Name
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="w-full py-2 px-3 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Operating Currency (ISO)
                </label>
                <input
                  type="text"
                  minLength={3}
                  maxLength={3}
                  required
                  disabled={!isAdmin}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  className="w-full py-2 px-3 text-sm font-mono uppercase border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Fixed Amount Tolerance (±{currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={!isAdmin}
                  value={toleranceAmount}
                  onChange={(e) => setToleranceAmount(parseFloat(e.target.value) || 0)}
                  className="w-full py-2 px-3 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Percentage Variance Tolerance (±%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  disabled={!isAdmin}
                  value={tolerancePct}
                  onChange={(e) => setTolerancePct(parseFloat(e.target.value) || 0)}
                  className="w-full py-2 px-3 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>
            </div>

            {isAdmin ? (
              <div className="pt-2 flex items-center space-x-3">
                <button
                  type="submit"
                  disabled={isSavingOrg}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-sm disabled:opacity-50 transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingOrg ? 'Saving...' : 'Save Organization Settings'}</span>
                </button>
                {orgSaveSuccess && (
                  <span className="text-xs text-emerald-600 font-semibold flex items-center">
                    <CheckCircle2 className="w-4 h-4 mr-1" /> Saved
                  </span>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic pt-2">
                Only Admin users can modify organization settings.
              </p>
            )}
          </form>
        </div>
      )}

      {/* TAB 3: Custom Approval Rules */}
      {activeTab === 'rules' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
          <div>
            <div className="flex items-center space-x-2.5 mb-1">
              <GitBranch className="w-5 h-5 text-emerald-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Multi-Tier Approval Threshold Rules
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Define which role (<code className="font-mono">approver</code> or{' '}
              <code className="font-mono">admin</code>) must sign off based on invoice total amount. Multiple matching tiers execute sequentially by step order.
            </p>
          </div>

          {ruleError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {ruleError}
            </div>
          )}

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">Step</th>
                  <th className="px-4 py-3 text-left">Rule Name</th>
                  <th className="px-4 py-3 text-right">Min Amount</th>
                  <th className="px-4 py-3 text-right">Max Amount</th>
                  <th className="px-4 py-3 text-center">Required Role</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {rules.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono font-bold text-slate-700">#{r.stepOrder}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{r.name}</td>
                    <td className="px-4 py-3 text-right font-mono">${r.minAmount.toFixed(2)}</td>
                    <td className="px-4 py-3 text-right font-mono">
                      {r.maxAmount != null ? `$${r.maxAmount.toFixed(2)}` : 'Unbounded (∞)'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase bg-purple-50 text-purple-700 border border-purple-200">
                        {r.requiredRole}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        disabled={!isAdmin}
                        onClick={() => handleToggleRule(r)}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          r.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {r.isActive ? 'Active' : 'Paused'}
                      </button>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteRule(r.id)}
                          className="text-slate-400 hover:text-red-600 p-1"
                          title="Delete rule"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {isAdmin && (
            <form
              onSubmit={handleCreateRule}
              className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Add New Approval Tier
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Rule Name (e.g. CFO Signoff)"
                  value={newRule.name}
                  onChange={(e) => setNewRule({ ...newRule, name: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Min ($)"
                  value={newRule.minAmount}
                  onChange={(e) =>
                    setNewRule({ ...newRule, minAmount: parseFloat(e.target.value) || 0 })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Max ($) or blank"
                  value={newRule.maxAmount}
                  onChange={(e) => setNewRule({ ...newRule, maxAmount: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                />
                <div className="flex space-x-2">
                  <select
                    value={newRule.requiredRole}
                    onChange={(e) =>
                      setNewRule({
                        ...newRule,
                        requiredRole: e.target.value as 'approver' | 'admin',
                      })
                    }
                    className="flex-1 px-2 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                  >
                    <option value="approver">Approver</option>
                    <option value="admin">Admin</option>
                  </select>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    title="Step Order"
                    value={newRule.stepOrder}
                    onChange={(e) =>
                      setNewRule({ ...newRule, stepOrder: parseInt(e.target.value, 10) || 1 })
                    }
                    className="w-14 px-2 py-2 border border-slate-300 rounded-lg text-xs font-mono text-center bg-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="inline-flex items-center space-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Rule</span>
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 4: Team Members & Role Access */}
      {activeTab === 'team' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
          <div>
            <div className="flex items-center space-x-2.5 mb-1">
              <Users className="w-5 h-5 text-emerald-600" />
              <h2 className="text-lg font-bold text-slate-900">Team Members &amp; Roles</h2>
            </div>
            <p className="text-xs text-slate-500">
              Manage organization users across <code className="font-mono">admin</code>,{' '}
              <code className="font-mono">approver</code>, and <code className="font-mono">member</code> roles.
            </p>
          </div>

          {memberError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {memberError}
            </div>
          )}

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">Name</th>
                  <th className="px-4 py-3 text-left">Email</th>
                  <th className="px-4 py-3 text-center">Role</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {members.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {m.name} {m.id === user?.id && <span className="text-emerald-600">(You)</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-600 font-mono">{m.email}</td>
                    <td className="px-4 py-3 text-center">
                      {isAdmin && m.id !== user?.id ? (
                        <select
                          value={m.role}
                          onChange={(e) =>
                            handleChangeMemberRole(m.id, e.target.value as UserRole)
                          }
                          className="px-2 py-1 border border-slate-300 rounded text-xs font-semibold uppercase bg-white"
                        >
                          <option value="member">member</option>
                          <option value="approver">approver</option>
                          <option value="admin">admin</option>
                        </select>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                          {m.role}
                        </span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        {m.id !== user?.id && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m.id)}
                            className="text-slate-400 hover:text-red-600 p-1"
                            title="Remove member"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {isAdmin && (
            <form
              onSubmit={handleAddMember}
              className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Invite / Add Team Member
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={newMember.name}
                  onChange={(e) => setNewMember({ ...newMember, name: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                />
                <input
                  type="email"
                  required
                  placeholder="Email Address"
                  value={newMember.email}
                  onChange={(e) => setNewMember({ ...newMember, email: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Initial Password (min 8)"
                  value={newMember.password}
                  onChange={(e) => setNewMember({ ...newMember, password: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                />
                <select
                  value={newMember.role}
                  onChange={(e) =>
                    setNewMember({ ...newMember, role: e.target.value as UserRole })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                >
                  <option value="approver">Approver</option>
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <button
                type="submit"
                className="inline-flex items-center space-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Team Member</span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
