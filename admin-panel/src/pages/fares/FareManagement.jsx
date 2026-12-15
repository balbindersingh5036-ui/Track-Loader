import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import fareService from '../../services/fareService';
import { isPassengerCategory } from '../../utils/vehicleCategories';
import { calculateSimulatorBreakdown, SIMULATOR_TABS } from '../../utils/fareSimulator';
import {
  Calculator,
  CheckCircle2,
  Edit3,
  Power,
  RefreshCw,
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
  Clock,
  ArrowRight,
  PlusCircle
} from 'lucide-react';

const FALLBACK_CATEGORIES = [
  // EV Passenger
  { type: 'electric-rickshaw', label: 'Electric Rickshaw', desc: 'Eco-friendly passenger e-rickshaw for city rides', category: 'EV_PASSENGER' },
  { type: 'electric-passenger-three-wheeler', label: 'Electric Passenger 3-Wheeler', desc: 'Zero-emission passenger three-wheeler', category: 'EV_PASSENGER' },
  { type: 'other-electric-passenger', label: 'Other Electric Passenger Vehicle', desc: 'Electric passenger transportation', category: 'EV_PASSENGER' },
  // Taxi
  { type: 'sedan', label: 'Sedan Taxi', desc: 'Comfortable 4-passenger sedan', category: 'TAXI' },
  { type: 'hatchback', label: 'Hatchback Taxi', desc: 'Compact and economical 4-passenger hatchback', category: 'TAXI' },
  { type: 'suv', label: 'SUV Taxi', desc: 'Spacious 6-7 passenger SUV', category: 'TAXI' },
  // Goods Transport
  { type: 'pickup', label: 'Pickup Truck', desc: 'e.g. Bolero Pik-Up, Dost (Up to 2.5 Tons)', category: 'GOODS_TRANSPORT' },
  { type: 'mini-truck', label: 'Mini Truck', desc: 'e.g. Tata Ace, Mahindra Jeeto (Up to 1.5 Tons)', category: 'GOODS_TRANSPORT' },
  { type: 'small-truck', label: 'Small Truck', desc: 'e.g. Tata 407, Eicher Pro 2049 (Up to 5 Tons)', category: 'GOODS_TRANSPORT' },
  { type: 'medium-truck', label: 'Medium Truck', desc: 'e.g. Eicher 17ft/19ft, BharatBenz 1217C (Up to 10 Tons)', category: 'GOODS_TRANSPORT' },
  { type: 'large-truck', label: 'Large Heavy Truck', desc: 'e.g. 10/12/14 Wheeler Multi-Axle (10+ Tons)', category: 'GOODS_TRANSPORT' }
];

export default function FareManagement() {
  const { user } = useSelector((state) => state.auth);
  const isSuperAdmin = Boolean(user?.isSuperAdmin);

  const [categories, setCategories] = useState([]);
  const [categoryTab, setCategoryTab] = useState('ALL');
  const [fares, setFares] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Editing state
  const [editingTarget, setEditingTarget] = useState(null); // category object or fare object
  const [editForm, setEditForm] = useState({
    baseFare: '0',
    includedDistanceKm: '0',
    perKmRate: '',
    perTonRate: '',
    minimumFare: '',
    loadingCharge: '0',
    unloadingCharge: '0',
    waitingCharge: '0',
    extraDistanceCharge: '0',
    nightChargePercent: '0'
  });

  // Confirmation Modal state
  const [confirmData, setConfirmData] = useState(null);
  const [saving, setSaving] = useState(false);

  // Independent Simulator states (EV Passenger, Taxi, Goods Transport)
  const [simTab, setSimTab] = useState('EV_PASSENGER');
  const [simVehicles, setSimVehicles] = useState({
    EV_PASSENGER: 'electric-rickshaw',
    TAXI: 'sedan',
    GOODS_TRANSPORT: 'medium-truck'
  });
  const [simDistances, setSimDistances] = useState({
    EV_PASSENGER: 10,
    TAXI: 10,
    GOODS_TRANSPORT: 100
  });
  const [simWaitingMinutes, setSimWaitingMinutes] = useState({
    EV_PASSENGER: 0,
    TAXI: 0,
    GOODS_TRANSPORT: 0
  });
  const [simNightFlags, setSimNightFlags] = useState({
    EV_PASSENGER: false,
    TAXI: false
  });
  const [calcWeight, setCalcWeight] = useState(2000);
  const [calcWeightUnit, setCalcWeightUnit] = useState('kg');
  const [goodsLoadingReq, setGoodsLoadingReq] = useState(false);
  const [goodsUnloadingReq, setGoodsUnloadingReq] = useState(false);
  const [goodsExtraKm, setGoodsExtraKm] = useState(0);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // 1. Fetch available vehicle categories (with current fare mapping)
      let cats = [];
      try {
        const catRes = await fareService.getCategories();
        cats = catRes.data?.data?.categories || [];
      } catch (err) {
        cats = [];
      }

      // Ensure all fallback categories exist
      const allTypes = new Set(cats.map(c => c.type));
      for (const fc of FALLBACK_CATEGORIES) {
        if (!allTypes.has(fc.type)) {
          cats.push({
            type: fc.type,
            label: fc.label,
            desc: fc.desc,
            category: fc.category,
            hasFare: false
          });
        }
      }

      // 2. Fetch full fare list
      const fareRes = await fareService.getFares();
      const loadedFares = fareRes.data?.data?.fares || [];
      setFares(loadedFares);

      // Merge fare metadata into categories
      const mergedCats = (cats.length > 0 ? cats : FALLBACK_CATEGORIES).map(c => {
        const matchingFare = loadedFares.find(f => f.vehicleType === c.type);
        const fallback = FALLBACK_CATEGORIES.find(fc => fc.type === c.type);
        const categoryGroup = c.category || fallback?.category || (isPassengerCategory(c.type) ? (c.type.includes('electric') ? 'EV_PASSENGER' : 'TAXI') : 'GOODS_TRANSPORT');
        return {
          ...c,
          category: categoryGroup,
          hasFare: Boolean(matchingFare),
          fare: matchingFare || null,
          baseFare: matchingFare?.baseFare ?? c.baseFare ?? 0,
          includedDistanceKm: matchingFare?.includedDistanceKm ?? c.includedDistanceKm ?? 0,
          perKmRate: matchingFare?.perKmRate ?? c.perKmRate ?? null,
          perTonRate: matchingFare?.perTonRate ?? c.perTonRate ?? null,
          minimumFare: matchingFare?.minimumFare ?? c.minimumFare ?? null,
          loadingCharge: matchingFare?.loadingCharge ?? 0,
          unloadingCharge: matchingFare?.unloadingCharge ?? 0,
          waitingCharge: matchingFare?.waitingCharge ?? 0,
          extraDistanceCharge: matchingFare?.extraDistanceCharge ?? 0,
          nightChargePercent: matchingFare?.nightChargePercent ?? 0,
          isActive: matchingFare ? matchingFare.isActive : false,
          updatedAt: matchingFare?.updatedAt || c.updatedAt || null,
          updatedBy: matchingFare?.updatedBy || c.updatedBy || null
        };
      });

      setCategories(mergedCats);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load vehicle pricing data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenEdit = (item) => {
    if (!isSuperAdmin) {
      setError('Only the designated Super Admin has permission to modify vehicle fare rates.');
      return;
    }

    const targetType = item.type || item.vehicleType;
    const isPassenger = isPassengerCategory(item);
    const isNewRecord = !item.hasFare && !item.fare;

    setEditingTarget(item);
    setEditForm({
      baseFare: isPassenger && isNewRecord ? '100' : (item.baseFare != null ? String(item.baseFare) : ''),
      includedDistanceKm: isPassenger && isNewRecord ? '5' : String(item.includedDistanceKm ?? 0),
      perKmRate: isPassenger && isNewRecord ? '20' : (item.perKmRate != null ? String(item.perKmRate) : ''),
      perTonRate: item.perTonRate != null ? String(item.perTonRate) : '',
      minimumFare: isPassenger && isNewRecord ? '100' : (item.minimumFare != null ? String(item.minimumFare) : ''),
      loadingCharge: String(item.loadingCharge ?? 0),
      unloadingCharge: String(item.unloadingCharge ?? 0),
      waitingCharge: String(item.waitingCharge ?? 0),
      extraDistanceCharge: String(item.extraDistanceCharge ?? 0),
      nightChargePercent: String(item.nightChargePercent ?? 0)
    });
    setError('');
    setSuccess('');
  };

  const handleReviewChanges = (e) => {
    e.preventDefault();
    if (!editingTarget) return;

    const targetType = editingTarget.type || editingTarget.vehicleType;
    const isPassenger = isPassengerCategory(editingTarget);

    const rawBaseFare = String(editForm.baseFare ?? '').trim();
    const baseFare = rawBaseFare === '' ? 0 : Number(rawBaseFare);
    const includedDistanceKm = isPassenger ? Number(editForm.includedDistanceKm || 0) : 0;
    const perKmRate = Number(editForm.perKmRate);
    const perTonRate = isPassenger ? 0 : Number(editForm.perTonRate);
    const minimumFare = Number(editForm.minimumFare);
    const loadingCharge = isPassenger ? 0 : Number(editForm.loadingCharge);
    const unloadingCharge = isPassenger ? 0 : Number(editForm.unloadingCharge);
    const waitingCharge = Number(editForm.waitingCharge);
    const extraDistanceCharge = isPassenger ? 0 : Number(editForm.extraDistanceCharge);
    const nightChargePercent = Number(editForm.nightChargePercent || 0);

    if (
      !Number.isFinite(baseFare) || baseFare < 0 ||
      (isPassenger && (!Number.isFinite(includedDistanceKm) || includedDistanceKm < 0)) ||
      !Number.isFinite(perKmRate) || perKmRate < 0 ||
      (!isPassenger && (!Number.isFinite(perTonRate) || perTonRate < 0)) ||
      !Number.isFinite(minimumFare) || minimumFare < 0 ||
      (!isPassenger && (!Number.isFinite(loadingCharge) || loadingCharge < 0)) ||
      (!isPassenger && (!Number.isFinite(unloadingCharge) || unloadingCharge < 0)) ||
      !Number.isFinite(waitingCharge) || waitingCharge < 0 ||
      (!isPassenger && (!Number.isFinite(extraDistanceCharge) || extraDistanceCharge < 0)) ||
      !Number.isFinite(nightChargePercent) || nightChargePercent < 0 || nightChargePercent > 500
    ) {
      setError('Please enter valid, non-negative numbers for all required rate fields.');
      return;
    }

    setConfirmData({
      category: targetType,
      categoryLabel: editingTarget.label || targetType,
      isPassenger,
      fareId: editingTarget.fare?._id || editingTarget._id || null,
      isNew: !editingTarget.hasFare && !editingTarget.fare && !editingTarget._id,
      current: {
        baseFare: editingTarget.baseFare ?? 0,
        includedDistanceKm: editingTarget.includedDistanceKm ?? 0,
        perKmRate: editingTarget.perKmRate ?? 0,
        perTonRate: editingTarget.perTonRate ?? 0,
        minimumFare: editingTarget.minimumFare ?? 0,
        loadingCharge: editingTarget.loadingCharge ?? 0,
        unloadingCharge: editingTarget.unloadingCharge ?? 0,
        waitingCharge: editingTarget.waitingCharge ?? 0,
        extraDistanceCharge: editingTarget.extraDistanceCharge ?? 0,
        nightChargePercent: editingTarget.nightChargePercent ?? 0
      },
      newRates: {
        baseFare,
        includedDistanceKm,
        perKmRate,
        perTonRate,
        minimumFare,
        loadingCharge,
        unloadingCharge,
        waitingCharge,
        extraDistanceCharge,
        nightChargePercent
      }
    });
  };

  const handleConfirmSave = async () => {
    if (!confirmData) return;
    setSaving(true);
    setError('');

    try {
      const payload = confirmData.isPassenger
        ? {
            baseFare: confirmData.newRates.baseFare,
            includedDistanceKm: confirmData.newRates.includedDistanceKm,
            perKmRate: confirmData.newRates.perKmRate,
            minimumFare: confirmData.newRates.minimumFare,
            waitingCharge: confirmData.newRates.waitingCharge,
            nightChargePercent: confirmData.newRates.nightChargePercent
          }
        : {
            perKmRate: confirmData.newRates.perKmRate,
            perTonRate: confirmData.newRates.perTonRate,
            minimumFare: confirmData.newRates.minimumFare,
            loadingCharge: confirmData.newRates.loadingCharge,
            unloadingCharge: confirmData.newRates.unloadingCharge,
            waitingCharge: confirmData.newRates.waitingCharge,
            extraDistanceCharge: confirmData.newRates.extraDistanceCharge
          };

      if (confirmData.isNew) {
        await fareService.createFare({
          vehicleType: confirmData.category,
          ...payload
        });
        setSuccess(`Dynamic pricing configured successfully for ${confirmData.categoryLabel}!`);
      } else {
        await fareService.updateFare(confirmData.fareId, payload);
        setSuccess(`Dynamic pricing updated successfully for ${confirmData.categoryLabel}!`);
      }

      setConfirmData(null);
      setEditingTarget(null);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save pricing changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (item) => {
    if (!isSuperAdmin) {
      setError('Only the designated Super Admin has permission to modify vehicle fare rates.');
      return;
    }

    const fareId = item.fare?._id || item._id;
    if (!fareId) return;

    try {
      await fareService.toggleFareStatus(fareId);
      await loadData();
      setSuccess(`Status toggled for ${item.label || item.vehicleType || item.type}`);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to toggle fare status.');
    }
  };

  const formatTimestamp = (dateStr, updatedBy) => {
    if (!dateStr) return 'Not yet updated';
    const d = new Date(dateStr);
    const formatted = d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
    const updater = updatedBy?.name ? ` by ${updatedBy.name}` : '';
    return `${formatted}${updater}`;
  };

  // Live Simulator calculation for active simulator tab
  const simCategoryVehicles = categories.filter((c) => c.category === simTab);
  const activeSimVehicleType = simVehicles[simTab] || simCategoryVehicles[0]?.type || '';
  const activeSimConfig = categories.find((c) => c.type === activeSimVehicleType) || null;
  const simResult = calculateSimulatorBreakdown(simTab, activeSimConfig, {
    distanceKm: simDistances[simTab],
    waitingMinutes: simWaitingMinutes[simTab],
    applyNightCharge: simTab !== 'GOODS_TRANSPORT' ? simNightFlags[simTab] : false,
    weight: calcWeight,
    weightUnit: calcWeightUnit,
    loadingRequired: goodsLoadingReq,
    unloadingRequired: goodsUnloadingReq,
    extraDistanceKm: goodsExtraKm
  });

  return (
    <div style={{ padding: '24px', maxWidth: '1280px', margin: '0 auto', color: '#1e293b' }}>
      {/* HEADER SECTION */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h1 style={{ fontSize: '26px', fontWeight: 'bold', margin: 0, color: '#0f172a' }}>
              Super Admin Vehicle Pricing Management
            </h1>
            {isSuperAdmin ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#dcfce7', color: '#166534', padding: '4px 10px', borderRadius: '14px', fontSize: '12px', fontWeight: '600' }}>
                <ShieldCheck size={14} /> Super Admin Authorized
              </span>
            ) : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#fef3c7', color: '#92400e', padding: '4px 10px', borderRadius: '14px', fontSize: '12px', fontWeight: '600' }}>
                <ShieldAlert size={14} /> View-Only Access
              </span>
            )}
          </div>
          <p style={{ margin: '6px 0 0 0', color: '#64748b', fontSize: '14px' }}>
            Configure and manage authoritative 3-tier road pricing per vehicle category. Only the designated Super Admin can modify rates.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '9px 16px',
            borderRadius: '8px',
            border: '1px solid #cbd5e1',
            background: 'white',
            fontWeight: '600',
            cursor: 'pointer',
            fontSize: '13px',
            boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
          }}
        >
          <RefreshCw size={14} /> Refresh Pricing
        </button>
      </div>

      {/* SUPER ADMIN RESTRICTION NOTICE (IF NOT SUPER ADMIN) */}
      {!isSuperAdmin && (
        <div style={{ padding: '14px 18px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '10px', color: '#92400e', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <ShieldAlert size={22} style={{ flexShrink: 0 }} />
          <div style={{ fontSize: '13px', lineHeight: '1.5' }}>
            <strong>Super Admin Protected:</strong> You are currently signed in as an Administrator in Read-Only mode. Under LoadBalbin security policy, vehicle pricing configuration and modifications are strictly restricted to the designated Super Admin.
          </div>
        </div>
      )}

      {/* FEEDBACK NOTICES */}
      {error && (
        <div style={{ padding: '14px 18px', background: '#fee2e2', border: '1px solid #f87171', borderRadius: '10px', color: '#b91c1c', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <AlertCircle size={20} style={{ flexShrink: 0 }} />
          <span style={{ fontSize: '14px', fontWeight: '500' }}>{error}</span>
        </div>
      )}

      {success && (
        <div style={{ padding: '14px 18px', background: '#dcfce7', border: '1px solid #4ade80', borderRadius: '10px', color: '#15803d', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <CheckCircle2 size={20} style={{ flexShrink: 0 }} />
          <span style={{ fontSize: '14px', fontWeight: '500' }}>{success}</span>
        </div>
      )}

      {/* PRICING FORMULA SPEC CARD */}
      <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '18px 20px', marginBottom: '24px' }}>
        <h3 style={{ margin: '0 0 10px 0', fontSize: '15px', fontWeight: '700', color: '#0f172a' }}>
          📐 Vehicle Road Pricing Formula
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px', fontSize: '13px', color: '#334155' }}>
          <div style={{ background: 'white', padding: '10px 14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <strong>1. Distance Charge:</strong><br />
            <code>ORS Road Distance (KM) × Rate per KM (₹)</code>
          </div>
          <div style={{ background: 'white', padding: '10px 14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <strong>2. Weight Charge:</strong><br />
            <code>(Cargo Weight KG / 1000) × Rate per Ton (₹)</code>
          </div>
          <div style={{ background: 'white', padding: '10px 14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <strong>3. Final Booking Fare:</strong><br />
            <code>MAX(Distance + Weight + Requested Handling Charges, Minimum Fare)</code>
          </div>
        </div>
      </div>

      {/* PRICING TABLE CARD */}
      <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden', marginBottom: '28px', boxShadow: '0 2px 4px rgba(0,0,0,0.03)' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: '16px', fontWeight: '700', margin: 0, color: '#1e293b' }}>
            Configured Vehicle Category Rates
          </h2>
          <span style={{ fontSize: '12px', color: '#64748b' }}>
            Total Categories: {categories.length}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '8px', padding: '12px 20px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', flexWrap: 'wrap' }}>
          {[
            { key: 'ALL', label: 'All Categories' },
            { key: 'EV_PASSENGER', label: 'EV Passenger' },
            { key: 'TAXI', label: 'Taxi' },
            { key: 'GOODS_TRANSPORT', label: 'Goods Transport' }
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setCategoryTab(tab.key)}
              style={{
                padding: '6px 14px',
                borderRadius: '20px',
                border: '1px solid',
                borderColor: categoryTab === tab.key ? '#0284c7' : '#cbd5e1',
                background: categoryTab === tab.key ? '#0284c7' : '#ffffff',
                color: categoryTab === tab.key ? '#ffffff' : '#475569',
                fontSize: '13px',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
            <thead>
              <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1', color: '#475569', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                <th style={{ padding: '14px 18px' }}>Vehicle Category</th>
                <th style={{ padding: '14px 18px' }}>Base Fare (₹)</th>
                <th style={{ padding: '14px 18px' }}>Rate per KM (₹)</th>
                <th style={{ padding: '14px 18px' }}>Rate per Ton (₹)</th>
                <th style={{ padding: '14px 18px' }}>Minimum Fare (₹)</th>
                <th style={{ padding: '14px 18px' }}>Night / Waiting</th>
                <th style={{ padding: '14px 18px' }}>Status</th>
                <th style={{ padding: '14px 18px' }}>Last Updated</th>
                <th style={{ padding: '14px 18px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="9" style={{ padding: '36px', textAlign: 'center', color: '#64748b' }}>
                    <RefreshCw className="animate-spin" size={24} style={{ margin: '0 auto 8px', display: 'block' }} />
                    Loading category pricing configurations...
                  </td>
                </tr>
              ) : categories.filter((c) => categoryTab === 'ALL' || c.category === categoryTab).length === 0 ? (
                <tr>
                  <td colSpan="9" style={{ padding: '36px', textAlign: 'center', color: '#64748b' }}>
                    No vehicle categories found in this section.
                  </td>
                </tr>
              ) : (
                categories
                  .filter((c) => categoryTab === 'ALL' || c.category === categoryTab)
                  .map((c) => {
                  const hasRates = c.perKmRate != null;
                  const isPassenger = isPassengerCategory(c);
                  return (
                    <tr key={c.type} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ fontWeight: '700', color: '#0f172a', fontSize: '15px' }}>
                          {c.label || c.type}
                        </div>
                        <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                          {c.desc || `Type identifier: ${c.type}`}
                        </div>
                      </td>

                      <td style={{ padding: '14px 18px', fontWeight: '700', color: hasRates ? '#0f172a' : '#94a3b8', fontSize: '14px' }}>
                        {hasRates ? `₹${c.baseFare ?? 0}` : '—'}
                        {isPassenger && hasRates && c.includedDistanceKm > 0 ? (
                          <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '500' }}>
                            Incl. {c.includedDistanceKm} km
                          </div>
                        ) : null}
                      </td>

                      <td style={{ padding: '14px 18px', fontWeight: '700', color: hasRates ? '#0284c7' : '#94a3b8', fontSize: '15px' }}>
                        {hasRates ? `₹${c.perKmRate}` : '—'}
                      </td>

                      <td style={{ padding: '14px 18px', fontWeight: '700', color: hasRates ? '#059669' : '#94a3b8', fontSize: '15px' }}>
                        {isPassenger ? (
                          <span style={{ color: '#94a3b8', fontSize: '12px', fontStyle: 'italic', fontWeight: '500' }}>
                            N/A (Passenger)
                          </span>
                        ) : hasRates ? (
                          `₹${c.perTonRate}`
                        ) : (
                          '—'
                        )}
                      </td>

                      <td style={{ padding: '14px 18px', fontWeight: '700', color: hasRates ? '#334155' : '#94a3b8', fontSize: '15px' }}>
                        {hasRates ? `₹${c.minimumFare}` : '—'}
                      </td>

                      <td style={{ padding: '14px 18px', fontSize: '12px', color: '#475569' }}>
                        {hasRates ? (
                          <div>
                            <div>Night: <strong>{c.nightChargePercent ?? 0}%</strong></div>
                            <div>Wait: <strong>₹{c.waitingCharge ?? 0}</strong></div>
                          </div>
                        ) : '—'}
                      </td>

                      <td style={{ padding: '14px 18px' }}>
                        {!hasRates ? (
                          <span style={{ display: 'inline-block', padding: '3px 9px', borderRadius: '12px', fontSize: '11px', fontWeight: '600', background: '#f1f5f9', color: '#64748b' }}>
                            Unconfigured
                          </span>
                        ) : (
                          <span style={{ display: 'inline-block', padding: '3px 9px', borderRadius: '12px', fontSize: '11px', fontWeight: '600', background: c.isActive ? '#dcfce7' : '#fee2e2', color: c.isActive ? '#15803d' : '#b91c1c' }}>
                            {c.isActive ? 'Active' : 'Inactive'}
                          </span>
                        )}
                      </td>

                      <td style={{ padding: '14px 18px', fontSize: '12px', color: '#64748b' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Clock size={12} />
                          <span>{formatTimestamp(c.updatedAt, c.updatedBy)}</span>
                        </div>
                      </td>

                      <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '8px' }}>
                          {isSuperAdmin ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(c)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '7px 12px',
                                  borderRadius: '6px',
                                  border: '1px solid #cbd5e1',
                                  background: hasRates ? '#f8fafc' : '#0284c7',
                                  color: hasRates ? '#1e293b' : 'white',
                                  cursor: 'pointer',
                                  fontSize: '12px',
                                  fontWeight: '600'
                                }}
                              >
                                {hasRates ? <><Edit3 size={13} /> Edit Rates</> : <><PlusCircle size={13} /> Set Pricing</>}
                              </button>

                              {hasRates && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleStatus(c)}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '7px 12px',
                                    borderRadius: '6px',
                                    border: '1px solid #cbd5e1',
                                    background: c.isActive ? '#fef2f2' : '#f0fdf4',
                                    color: c.isActive ? '#dc2626' : '#16a34a',
                                    cursor: 'pointer',
                                    fontSize: '12px',
                                    fontWeight: '600'
                                  }}
                                >
                                  <Power size={13} /> {c.isActive ? 'Disable' : 'Enable'}
                                </button>
                              )}
                            </>
                          ) : (
                            <span style={{ fontSize: '12px', color: '#94a3b8', fontStyle: 'italic' }}>
                              Super Admin only
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* EDIT MODAL */}
      {editingTarget && !confirmData && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(2px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div style={{ background: 'white', borderRadius: '14px', padding: '28px', width: '460px', maxWidth: '100%', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#0f172a' }}>
                  {editingTarget.hasFare || editingTarget.fare ? 'Edit Category Pricing' : 'Configure Category Pricing'}
                </h3>
                <span style={{ fontSize: '13px', color: '#0284c7', fontWeight: '600' }}>
                  {editingTarget.label || editingTarget.type || editingTarget.vehicleType}
                </span>
              </div>
            </div>

            <p style={{ margin: '0 0 20px 0', fontSize: '13px', color: '#64748b', lineHeight: '1.5' }}>
              Set admin-controlled route, weight, handling, waiting, and extra-distance rates. No prices are prefilled for new services.
            </p>

            <form onSubmit={handleReviewChanges}>
              {isPassengerCategory(editingTarget) ? (
                <>
                  {/* PASSENGER FARE FIELDS ONLY (EV Passenger & Taxi) */}
                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                      1. Base Fare (₹)
                    </label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '12px', top: '10px', color: '#64748b', fontWeight: '600' }}>₹</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Optional (defaults to 0)"
                        value={editForm.baseFare}
                        onChange={(e) => setEditForm({ ...editForm, baseFare: e.target.value })}
                        style={{ width: '100%', padding: '10px 12px 10px 28px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>Optional — leave blank if no base fare applies.</span>
                  </div>

                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                      2. Included Distance (KM) *
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      required
                      placeholder="e.g. 5"
                      value={editForm.includedDistanceKm}
                      onChange={(e) => setEditForm({ ...editForm, includedDistanceKm: e.target.value })}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                    />
                    <span style={{ fontSize: '11px', color: '#64748b' }}>Distance covered within Base Fare before per-km rate applies.</span>
                  </div>

                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                      3. Additional Rate Per KM (₹) *
                    </label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '12px', top: '10px', color: '#64748b', fontWeight: '600' }}>₹</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        placeholder="e.g. 20"
                        value={editForm.perKmRate}
                        onChange={(e) => setEditForm({ ...editForm, perKmRate: e.target.value })}
                        style={{ width: '100%', padding: '10px 12px 10px 28px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>Charged per KM beyond Included Distance: Base + max(0, dist - incl) × rate.</span>
                  </div>

                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                      4. Minimum Fare (₹) *
                    </label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '12px', top: '10px', color: '#64748b', fontWeight: '600' }}>₹</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        placeholder="e.g. 100"
                        value={editForm.minimumFare}
                        onChange={(e) => setEditForm({ ...editForm, minimumFare: e.target.value })}
                        style={{ width: '100%', padding: '10px 12px 10px 28px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>Guaranteed minimum fare floor.</span>
                  </div>

                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                      5. Waiting Charge (₹ / hour)
                    </label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '12px', top: '10px', color: '#64748b', fontWeight: '600' }}>₹</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={editForm.waitingCharge}
                        onChange={(e) => setEditForm({ ...editForm, waitingCharge: e.target.value })}
                        style={{ width: '100%', padding: '10px 12px 10px 28px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>Optional waiting charge prorated per hour.</span>
                  </div>

                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                      6. Night Charge (%)
                    </label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '12px', top: '10px', color: '#64748b', fontWeight: '600' }}>%</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="500"
                        value={editForm.nightChargePercent}
                        onChange={(e) => setEditForm({ ...editForm, nightChargePercent: e.target.value })}
                        style={{ width: '100%', padding: '10px 12px 10px 28px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>Optional night surcharge percentage (0–500%).</span>
                  </div>
                </>
              ) : (
                <>
                  {/* GOODS TRANSPORT FIELDS (Preserved unchanged) */}
                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                      1. Rate Per KM (₹) *
                    </label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '12px', top: '10px', color: '#64748b', fontWeight: '600' }}>₹</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        placeholder="e.g. 22.00"
                        value={editForm.perKmRate}
                        onChange={(e) => setEditForm({ ...editForm, perKmRate: e.target.value })}
                        style={{ width: '100%', padding: '10px 12px 10px 28px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>Applied to actual OpenRouteService (ORS) road distance.</span>
                  </div>

                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                      2. Rate Per Ton (₹) *
                    </label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '12px', top: '10px', color: '#64748b', fontWeight: '600' }}>₹</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        placeholder="e.g. 80.00"
                        value={editForm.perTonRate}
                        onChange={(e) => setEditForm({ ...editForm, perTonRate: e.target.value })}
                        style={{ width: '100%', padding: '10px 12px 10px 28px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>Applied to cargo weight converted to tons (KG / 1000).</span>
                  </div>

                  <div style={{ marginBottom: '22px' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                      3. Minimum Fare (₹) *
                    </label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '12px', top: '10px', color: '#64748b', fontWeight: '600' }}>₹</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        placeholder="e.g. 350.00"
                        value={editForm.minimumFare}
                        onChange={(e) => setEditForm({ ...editForm, minimumFare: e.target.value })}
                        style={{ width: '100%', padding: '10px 12px 10px 28px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>Guaranteed floor fare applied if formula total is less.</span>
                  </div>

                  {[
                    ['loadingCharge', 'Loading Charge (₹)', 'Flat per booking when loading is requested'],
                    ['unloadingCharge', 'Unloading Charge (₹)', 'Flat per booking when unloading is requested'],
                    ['waitingCharge', 'Waiting Charge (₹ / hour)', 'Prorated per hour from recorded waiting time'],
                    ['extraDistanceCharge', 'Extra Distance Charge (₹ / km)', 'Applied per km beyond the estimated route']
                  ].map(([field, label, hint], index) => (
                    <div key={field} style={{ marginBottom: '16px' }}>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                        {index + 4}. {label}
                      </label>
                      <div style={{ position: 'relative' }}>
                        <span style={{ position: 'absolute', left: '12px', top: '10px', color: '#64748b', fontWeight: '600' }}>₹</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={editForm[field]}
                          onChange={(event) => setEditForm({ ...editForm, [field]: event.target.value })}
                          style={{ width: '100%', padding: '10px 12px 10px 28px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                        />
                      </div>
                      <span style={{ fontSize: '11px', color: '#64748b' }}>{hint}</span>
                    </div>
                  ))}
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setEditingTarget(null)}
                  style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', fontWeight: '600', cursor: 'pointer', fontSize: '13px' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '9px 20px', borderRadius: '8px', border: 'none', background: '#0284c7', color: 'white', fontWeight: '600', cursor: 'pointer', fontSize: '13px' }}
                >
                  Review Changes <ArrowRight size={14} style={{ verticalAlign: 'middle', marginLeft: '4px' }} />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRMATION MODAL BEFORE SAVING */}
      {confirmData && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.7)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1050, padding: '20px' }}>
          <div style={{ background: 'white', borderRadius: '14px', padding: '28px', width: '500px', maxWidth: '100%', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
              <div style={{ background: '#e0f2fe', padding: '8px', borderRadius: '8px', color: '#0284c7' }}>
                <ShieldCheck size={24} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#0f172a' }}>
                  Confirm Pricing Update
                </h3>
                <span style={{ fontSize: '13px', color: '#64748b' }}>
                  Category: <strong>{confirmData.categoryLabel}</strong>
                </span>
              </div>
            </div>

            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px 16px', marginBottom: '18px', fontSize: '13px', color: '#475569', lineHeight: '1.5' }}>
              <strong>Important Notice:</strong> These updated rates will immediately take effect for all future bookings. Existing historical bookings retain their original locked pricing snapshots.
            </div>

            {/* COMPARISON TABLE */}
            <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '22px', fontSize: '13px' }}>
              <thead>
                <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                  <th style={{ padding: '10px 12px', textAlign: 'left' }}>Pricing Parameter</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Current Rate</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', color: '#0284c7' }}>New Rate</th>
                </tr>
              </thead>
              <tbody>
                {confirmData.isPassenger ? (
                  <>
                    <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '10px 12px', fontWeight: '600' }}>Base Fare</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', color: '#64748b' }}>₹{confirmData.current.baseFare}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', color: '#0284c7' }}>₹{confirmData.newRates.baseFare}</td>
                    </tr>
                    <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '10px 12px', fontWeight: '600' }}>Included Distance</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', color: '#64748b' }}>{confirmData.current.includedDistanceKm} km</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', color: '#0284c7' }}>{confirmData.newRates.includedDistanceKm} km</td>
                    </tr>
                    <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '10px 12px', fontWeight: '600' }}>Additional Rate Per KM</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', color: '#64748b' }}>₹{confirmData.current.perKmRate}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', color: '#0284c7' }}>₹{confirmData.newRates.perKmRate}</td>
                    </tr>
                    <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '10px 12px', fontWeight: '600' }}>Minimum Fare</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', color: '#64748b' }}>₹{confirmData.current.minimumFare}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', color: '#334155' }}>₹{confirmData.newRates.minimumFare}</td>
                    </tr>
                    <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '10px 12px', fontWeight: '600' }}>Waiting Charge / Hour</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', color: '#64748b' }}>₹{confirmData.current.waitingCharge}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', color: '#334155' }}>₹{confirmData.newRates.waitingCharge}</td>
                    </tr>
                    <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '10px 12px', fontWeight: '600' }}>Night Charge (%)</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', color: '#64748b' }}>{confirmData.current.nightChargePercent}%</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', color: '#334155' }}>{confirmData.newRates.nightChargePercent}%</td>
                    </tr>
                  </>
                ) : (
                  <>
                    <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '10px 12px', fontWeight: '600' }}>Rate Per KM</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', color: '#64748b' }}>₹{confirmData.current.perKmRate}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', color: '#0284c7' }}>₹{confirmData.newRates.perKmRate}</td>
                    </tr>
                    <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '10px 12px', fontWeight: '600' }}>Rate Per Ton</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', color: '#64748b' }}>₹{confirmData.current.perTonRate}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', color: '#059669' }}>₹{confirmData.newRates.perTonRate}</td>
                    </tr>
                    {[
                      ['Minimum Fare', 'minimumFare'],
                      ['Loading Charge', 'loadingCharge'],
                      ['Unloading Charge', 'unloadingCharge'],
                      ['Waiting Charge / Hour', 'waitingCharge'],
                      ['Extra Distance / KM', 'extraDistanceCharge']
                    ].map(([label, field]) => (
                      <tr key={field} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '10px 12px', fontWeight: '600' }}>{label}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#64748b' }}>₹{confirmData.current[field]}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', color: '#334155' }}>₹{confirmData.newRates[field]}</td>
                      </tr>
                    ))}
                  </>
                )}
              </tbody>
            </table>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmData(null)}
                style={{ padding: '10px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', fontWeight: '600', cursor: 'pointer', fontSize: '13px' }}
              >
                Back to Edit
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmSave}
                style={{ padding: '10px 22px', borderRadius: '8px', border: 'none', background: '#059669', color: 'white', fontWeight: '700', cursor: 'pointer', fontSize: '13px' }}
              >
                {saving ? 'Applying Rates...' : 'Confirm & Save Pricing'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LIVE INTERACTIVE FARE SIMULATORS (3 INDEPENDENT CATEGORY SIMULATORS) */}
      <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '24px', boxShadow: '0 2px 4px rgba(0,0,0,0.03)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ background: '#e0f2fe', padding: '6px', borderRadius: '8px', color: '#0284c7' }}>
              <Calculator size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '700', color: '#0f172a' }}>
                Live Road Pricing Simulator & Verification
              </h3>
              <span style={{ fontSize: '12px', color: '#64748b' }}>
                Independent category simulators reading active fare configurations saved in the database.
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {SIMULATOR_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSimTab(tab.key)}
                style={{
                  padding: '8px 16px',
                  borderRadius: '20px',
                  border: '1px solid',
                  borderColor: simTab === tab.key ? '#0284c7' : '#cbd5e1',
                  background: simTab === tab.key ? '#0284c7' : '#ffffff',
                  color: simTab === tab.key ? '#ffffff' : '#475569',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* SIMULATOR INPUTS */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px', marginBottom: '18px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>
              {simTab === 'EV_PASSENGER' ? 'EV Passenger Vehicle' : simTab === 'TAXI' ? 'Taxi Vehicle' : 'Goods Vehicle'}
            </label>
            <select
              value={activeSimVehicleType}
              onChange={(e) => setSimVehicles((prev) => ({ ...prev, [simTab]: e.target.value }))}
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
            >
              {simCategoryVehicles.map((c) => (
                <option key={c.type} value={c.type}>
                  {c.label || c.type} {c.perKmRate != null ? `(₹${c.perKmRate}/km)` : '(Unconfigured)'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>
              ORS Road Distance (KM)
            </label>
            <input
              type="number"
              min="0"
              step="0.1"
              value={simDistances[simTab]}
              onChange={(e) => setSimDistances((prev) => ({ ...prev, [simTab]: e.target.value }))}
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>
              Waiting Time (Minutes)
            </label>
            <input
              type="number"
              min="0"
              value={simWaitingMinutes[simTab]}
              onChange={(e) => setSimWaitingMinutes((prev) => ({ ...prev, [simTab]: e.target.value }))}
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
            />
          </div>

          {simTab !== 'GOODS_TRANSPORT' ? (
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer', fontSize: '13px', fontWeight: '600', color: '#334155' }}>
                <input
                  type="checkbox"
                  checked={Boolean(simNightFlags[simTab])}
                  onChange={(e) => setSimNightFlags((prev) => ({ ...prev, [simTab]: e.target.checked }))}
                />
                Apply Night Charge ({activeSimConfig?.nightChargePercent ?? 0}%)
              </label>
            </div>
          ) : (
            <>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>
                  Cargo Weight
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="number"
                    min="0"
                    value={calcWeight}
                    onChange={(e) => setCalcWeight(e.target.value)}
                    style={{ flex: 1, padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                  <select
                    value={calcWeightUnit}
                    onChange={(e) => setCalcWeightUnit(e.target.value)}
                    style={{ width: '80px', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  >
                    <option value="kg">KG</option>
                    <option value="ton">Tons</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>
                  Extra Distance (KM)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={goodsExtraKm}
                  onChange={(e) => setGoodsExtraKm(e.target.value)}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
                <label style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '6px', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}>
                  <input type="checkbox" checked={goodsLoadingReq} onChange={(e) => setGoodsLoadingReq(e.target.checked)} />
                  Loading
                </label>
                <label style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '6px', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}>
                  <input type="checkbox" checked={goodsUnloadingReq} onChange={(e) => setGoodsUnloadingReq(e.target.checked)} />
                  Unloading
                </label>
              </div>
            </>
          )}
        </div>

        {/* CALCULATION BREAKDOWN */}
        {!simResult.isConfigured ? (
          <div style={{ background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: '10px', padding: '16px 20px', color: '#92400e', fontSize: '13px', fontWeight: '600' }}>
            No fare configuration saved yet for <strong>{activeSimConfig?.label || activeSimVehicleType}</strong>. Click <strong>Set Pricing</strong> in the table above to configure rates in the database.
          </div>
        ) : simResult.isPassenger ? (
          <div style={{ background: '#f8fafc', borderRadius: '10px', padding: '18px 20px', border: '1px solid #e2e8f0' }}>
            {!simResult.isActive && (
              <div style={{ marginBottom: '10px', padding: '6px 10px', borderRadius: '6px', background: '#fee2e2', color: '#b91c1c', fontSize: '12px', fontWeight: '600' }}>
                Note: This fare configuration is currently Inactive.
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px' }}>
              <span>Base Fare (includes first {simResult.includedDistanceKm} km):</span>
              <strong style={{ color: '#0f172a' }}>₹{simResult.baseFare.toFixed(2)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px' }}>
              <span>Additional Distance ({simResult.billableDistanceKm} km × ₹{simResult.ratePerKm}/km):</span>
              <strong style={{ color: '#0284c7' }}>₹{simResult.distanceCharge.toFixed(2)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', color: '#64748b' }}>
              <span>Waiting Charge ({simResult.waitingMinutes} min @ ₹{simResult.waitingChargeRate}/hr):</span>
              <span>₹{simResult.waitingCharge.toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', color: '#64748b' }}>
              <span>Night Charge ({simResult.applyNightCharge ? `${simResult.nightChargePercent}%` : 'Not applied'}):</span>
              <span>₹{simResult.nightChargeAmount.toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', color: '#64748b' }}>
              <span>Minimum Fare Threshold:</span>
              <span>₹{simResult.minimumFare.toFixed(2)}</span>
            </div>
            <hr style={{ border: 'none', borderTop: '1px solid #cbd5e1', margin: '12px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <span style={{ fontSize: '15px', fontWeight: '700', color: '#0f172a' }}>Authoritative Final Fare:</span>
                <div style={{ fontSize: '11px', color: '#64748b' }}>MAX(₹{simResult.formulaTotal.toFixed(2)}, ₹{simResult.minimumFare.toFixed(2)})</div>
              </div>
              <strong style={{ fontSize: '22px', fontWeight: '800', color: '#0284c7' }}>
                ₹{simResult.finalFare.toFixed(2)}
              </strong>
            </div>
          </div>
        ) : (
          <div style={{ background: '#f8fafc', borderRadius: '10px', padding: '18px 20px', border: '1px solid #e2e8f0' }}>
            {!simResult.isActive && (
              <div style={{ marginBottom: '10px', padding: '6px 10px', borderRadius: '6px', background: '#fee2e2', color: '#b91c1c', fontSize: '12px', fontWeight: '600' }}>
                Note: This fare configuration is currently Inactive.
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px' }}>
              <span>Distance Charge ({simResult.distanceKm} km × ₹{simResult.ratePerKm}/km):</span>
              <strong style={{ color: '#0284c7' }}>₹{simResult.distanceCharge.toFixed(2)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px' }}>
              <span>Weight Charge ({simResult.weightInTon.toFixed(2)} tons × ₹{simResult.ratePerTon}/ton):</span>
              <strong style={{ color: '#059669' }}>₹{simResult.weightCharge.toFixed(2)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', color: '#64748b' }}>
              <span>Loading / Unloading Charges:</span>
              <span>₹{(simResult.loadingCharge + simResult.unloadingCharge).toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', color: '#64748b' }}>
              <span>Waiting ({simResult.waitingMinutes}m) & Extra Distance ({simResult.extraDistanceKm} km):</span>
              <span>₹{(simResult.waitingCharge + simResult.extraDistanceCharge).toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', color: '#64748b' }}>
              <span>Minimum Fare Threshold:</span>
              <span>₹{simResult.minimumFare.toFixed(2)}</span>
            </div>
            <hr style={{ border: 'none', borderTop: '1px solid #cbd5e1', margin: '12px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <span style={{ fontSize: '15px', fontWeight: '700', color: '#0f172a' }}>Authoritative Final Fare:</span>
                <div style={{ fontSize: '11px', color: '#64748b' }}>MAX(₹{simResult.formulaTotal.toFixed(2)}, ₹{simResult.minimumFare.toFixed(2)})</div>
              </div>
              <strong style={{ fontSize: '22px', fontWeight: '800', color: '#0284c7' }}>
                ₹{simResult.finalFare.toFixed(2)}
              </strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
