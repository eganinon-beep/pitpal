import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Car, Plus, Droplet, Wrench, AlertTriangle, 
  TrendingUp, Gauge, ChevronRight, ChevronDown, CheckCircle2, CalendarClock, FileText, Calendar
} from 'lucide-react';
import { Vehicle, FuelRefill, MaintenanceLog, RenewalReminder, UserPreferences } from '../types';
import { formatCurrency, formatEfficiency, formatDate, calculateRefillEfficiencies } from '../utils';

interface DashboardTabProps {
  vehicles: Vehicle[];
  refills: FuelRefill[];
  maintenanceLogs: MaintenanceLog[];
  reminders: RenewalReminder[];
  preferences: UserPreferences;
  selectedVehicleId: string | 'all';
  setSelectedVehicleId: (id: string | 'all') => void;
  onNavigateToTab: (tabId: string) => void;
  onSelectRecentOperation?: (id: string, type: 'refill' | 'maintenance' | 'odometer', vehicleId: string) => void;
  onSelectDocument?: (reminderId: string) => void;
}

export default function DashboardTab({
  vehicles,
  refills,
  maintenanceLogs,
  reminders,
  preferences,
  selectedVehicleId,
  setSelectedVehicleId,
  onNavigateToTab,
  onSelectRecentOperation,
  onSelectDocument
}: DashboardTabProps) {
  // Filter entities according to selected vehicle
  const currentVehicleRefills = selectedVehicleId === 'all' 
    ? refills 
    : refills.filter(r => r.vehicleId === selectedVehicleId);

  const currentVehicleMaintenance = selectedVehicleId === 'all'
    ? maintenanceLogs
    : maintenanceLogs.filter(m => m.vehicleId === selectedVehicleId);

  const currentVehicleReminders = selectedVehicleId === 'all'
    ? reminders
    : reminders.filter(r => r.vehicleId === selectedVehicleId || r.vehicleId === 'all');

  // Statistics calculation
  // 1. Average Efficiency
  const refillsWithEfficiency = calculateRefillEfficiencies(currentVehicleRefills, preferences);
  const validEfficiencies = refillsWithEfficiency
    .map(r => r.efficiency)
    .filter((e): e is number => e !== undefined && e > 0);
  
  const avgEfficiency = selectedVehicleId !== 'all' && validEfficiencies.length > 0
    ? validEfficiencies.reduce((sum, val) => sum + val, 0) / validEfficiencies.length
    : null;

  // 2. Odometer
  const selectedVehicle = vehicles.find(v => v.id === selectedVehicleId);
  const currentOdometerDisplay = selectedVehicle
    ? `${selectedVehicle.currentOdometer.toLocaleString()} ${preferences.distanceUnit}`
    : '--';
  
  const parseLocalDate = (dateStr: string) => {
    if (!dateStr) return null;
    const normalized = dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`;
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return null;
    d.setHours(0, 0, 0, 0);
    return d;
  };

  const todayMidnight = new Date();
  todayMidnight.setHours(0, 0, 0, 0);

  const dashboardDocuments = currentVehicleReminders
    .filter(rem => !rem.completed)
    .map(rem => {
      const dueDate = parseLocalDate(rem.dueDate);
      if (!dueDate) return null;
      const isExpired = dueDate < todayMidnight;
      const warningThreshold = new Date(todayMidnight);
      warningThreshold.setDate(todayMidnight.getDate() + rem.alertDaysBefore);
      const isUpcoming = !isExpired && dueDate <= warningThreshold;
      if (!isExpired && !isUpcoming) return null;

      const diffDays = Math.round((dueDate.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
      const vehicle = vehicles.find(v => v.id === rem.vehicleId);
      return {
        reminder: rem,
        vehicle,
        dueDate,
        diffDays,
        isExpired,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => {
      if (a.isExpired !== b.isExpired) return a.isExpired ? -1 : 1;
      return a.dueDate.getTime() - b.dueDate.getTime();
    });

  const expiredCount = dashboardDocuments.filter(item => item.isExpired).length;
  const upcomingCount = dashboardDocuments.length - expiredCount;

  const [showDocumentsList, setShowDocumentsList] = useState(false);
  const [showScheduledServicesList, setShowScheduledServicesList] = useState(false);

  // Scheduled services alert calculation

  const oneMonthFromToday = new Date(todayMidnight);
  oneMonthFromToday.setMonth(todayMidnight.getMonth() + 1);

  const dashboardScheduledServices = currentVehicleMaintenance
    .filter(m => m.status === 'Scheduled')
    .map(service => {
      const vehicle = vehicles.find(v => v.id === service.vehicleId);
      const isMotorcycle = (vehicle?.vehicleType || '').toLowerCase() === 'motorcycle';
      const mileageThresholdKm = isMotorcycle ? 500 : 1000;
      const mileageThreshold = preferences.distanceUnit === 'mi'
        ? mileageThresholdKm * 0.621371
        : mileageThresholdKm;

      const serviceDate = parseLocalDate(service.date);
      const isDateOverdue = serviceDate !== null && serviceDate < todayMidnight;
      const isWithinOneMonth = serviceDate !== null && serviceDate <= oneMonthFromToday;

      const hasTargetOdometer = service.odometer > 0 && vehicle !== undefined;
      const remainingDistance = hasTargetOdometer ? service.odometer - vehicle.currentOdometer : null;
      const isOdometerOverdue = remainingDistance !== null && remainingDistance < 0;
      const isWithinMileageThreshold = remainingDistance !== null && remainingDistance <= mileageThreshold;

      const qualifies = isWithinOneMonth || isWithinMileageThreshold;
      const isOverdue = isDateOverdue || isOdometerOverdue;

      return {
        service,
        vehicle,
        serviceDate,
        remainingDistance,
        qualifies,
        isOverdue,
      };
    })
    .filter(item => item.qualifies)
    .sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      if (a.serviceDate && b.serviceDate) {
        const diff = a.serviceDate.getTime() - b.serviceDate.getTime();
        if (diff !== 0) return diff;
      } else if (a.serviceDate && !b.serviceDate) {
        return -1;
      } else if (!a.serviceDate && b.serviceDate) {
        return 1;
      }
      if (a.remainingDistance !== null && b.remainingDistance !== null) {
        return a.remainingDistance - b.remainingDistance;
      }
      return 0;
    });

  const overdueServiceCount = dashboardScheduledServices.filter(item => item.isOverdue).length;
  const upcomingServiceCount = dashboardScheduledServices.length - overdueServiceCount;

  const [visibleOperationsCount, setVisibleOperationsCount] = useState(10);

  useEffect(() => {
    setVisibleOperationsCount(10);
  }, [selectedVehicleId]);

  // Recent combined timeline items
  const combinedTimelineItems = [
    ...currentVehicleRefills.map(r => ({
      id: r.id,
      type: 'refill' as const,
      date: r.date,
      title: 'Fuel Refill',
      subtitle: `${r.volume} ${preferences.volumeUnit} Refilled`,
      amount: r.totalCost,
      status: 'Completed',
      vehicleId: r.vehicleId,
    })),
    ...currentVehicleMaintenance.map(m => {
      const isOdometerUpdate = m.serviceType === 'Odometer Update';
      return {
        id: m.id,
        type: isOdometerUpdate ? ('odometer' as const) : ('maintenance' as const),
        date: m.date,
        title: isOdometerUpdate ? 'Odometer Reading' : m.serviceType,
        subtitle: isOdometerUpdate
          ? `${m.odometer.toLocaleString()} ${preferences.distanceUnit}`
          : (m.title === 'Odometer Reading Updated' ? '' : m.title),
        amount: m.cost,
        status: m.status,
        vehicleId: m.vehicleId,
      };
    })
  ].sort((a, b) => {
    const dateDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
    if (dateDiff !== 0) return dateDiff;
    if (a.type === 'odometer' && b.type !== 'odometer') return -1;
    if (b.type === 'odometer' && a.type !== 'odometer') return 1;
    return b.id.localeCompare(a.id);
  });

  const visibleTimelineItems = combinedTimelineItems.slice(0, visibleOperationsCount);

  return (
    <div className="space-y-6 pb-24" id="dashboard-tab-container">
      {/* Horizontal Vehicle Selector */}
      <div className="space-y-2">
        <div className="relative px-1">
          <select
            id="vehicle-select-dropdown"
            value={selectedVehicleId}
            onChange={(e) => setSelectedVehicleId(e.target.value)}
            className="w-full h-11 pl-11 pr-10 bg-white border border-slate-200 rounded-2xl text-slate-700 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 appearance-none cursor-pointer transition shadow-sm"
          >
            <option value="all">All Vehicles</option>
            {vehicles.map(v => (
              <option key={v.id} value={v.id}>
                {v.name} {v.licensePlate ? `(${v.licensePlate})` : ''}
              </option>
            ))}
          </select>
          <div className="absolute left-5 top-1/2 -translate-y-1/2 pointer-events-none flex items-center">
            {selectedVehicleId === 'all' ? (
              <Car className="h-4 w-4 text-indigo-600" />
            ) : (
              <span 
                className="w-3 h-3 rounded-full block border border-slate-100 shadow-sm" 
                style={{ backgroundColor: vehicles.find(v => v.id === selectedVehicleId)?.color || '#6366f1' }}
              />
            )}
          </div>
          <div className="absolute right-5 top-1/2 -translate-y-1/2 pointer-events-none flex items-center">
            <svg className="h-4 w-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>
      </div>

      {/* 2. Stat Widgets Bento Grid */}
      <div className="grid grid-cols-2 gap-4">
        {/* Dynamic Odometer Card (Gauge) */}
        <div className="bg-white border border-slate-200 shadow-sm rounded-3xl p-5 flex flex-col justify-between hover:border-slate-350 transition duration-200">
          <div className="flex justify-between items-start">
            <div className="p-2 bg-slate-50 text-slate-600 rounded-xl border border-slate-100">
              <Gauge className="h-4 w-4" />
            </div>
            <span className="text-[9px] font-bold text-slate-500 bg-slate-50 px-2 py-0.5 rounded-full tracking-wider">{preferences.distanceUnit}</span>
          </div>
          <div className="mt-4 space-y-0.5">
            <h5 className="text-lg font-black font-sans text-slate-900 tracking-tight truncate">
              {currentOdometerDisplay}
            </h5>
            <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Odometer Reading</p>
          </div>
        </div>

        {/* Efficiency Card (Avg Fuel) */}
        <div className="bg-white border border-slate-200 shadow-sm rounded-3xl p-5 flex flex-col justify-between hover:border-slate-350 transition duration-200">
          <div className="flex justify-between items-start">
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-100">
              <TrendingUp className="h-4 w-4" />
            </div>
            <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">{preferences.efficiencyUnit}</span>
          </div>
          <div className="mt-4 space-y-0.5">
            <h5 className="text-2xl font-black font-sans text-slate-900 tracking-tight">
              {avgEfficiency ? avgEfficiency.toFixed(1) : '--'}
            </h5>
            <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">
              Fuel Efficiency
            </p>
          </div>
        </div>
      </div>

      {/* 3. Urgent Renewal Notifications banner */}
      <AnimatePresence>
        {indigoRenAlert(
          expiredCount,
          upcomingCount,
          showDocumentsList,
          () => setShowDocumentsList(prev => !prev),
          dashboardDocuments,
          selectedVehicleId,
          (reminderId) => onSelectDocument?.(reminderId)
        )}
      </AnimatePresence>

      {/* 4. Scheduled Service Alert banner & expandable list */}
      <AnimatePresence>
        {scheduledServiceAlert(
          overdueServiceCount,
          upcomingServiceCount,
          showScheduledServicesList,
          () => setShowScheduledServicesList(prev => !prev),
          dashboardScheduledServices,
          selectedVehicleId,
          preferences.distanceUnit,
          (service) => onSelectRecentOperation?.(service.id, 'maintenance', service.vehicleId)
        )}
      </AnimatePresence>

      {/* 5. Key Timeline Feed (Bento Style) */}
      <div className="bg-white border border-slate-200 shadow-sm rounded-3xl p-6 space-y-4">
        <div className="flex justify-between items-center border-b border-slate-50 pb-2">
          <span className="text-[10px] font-black text-slate-400 tracking-widest uppercase">Recent Operations</span>
        </div>

        {visibleTimelineItems.length === 0 ? (
          <div className="text-center py-8 space-y-2 border border-dashed border-slate-200 rounded-2xl">
            <CalendarClock className="h-8 w-8 text-slate-300 mx-auto" />
            <p className="text-slate-500 text-xs font-semibold">No operations logged recently.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleTimelineItems.map((item, index) => {
              const v = vehicles.find(veh => veh.id === item.vehicleId);
              return (
                <div 
                  key={`${item.id}-${index}`} 
                  onClick={() => onSelectRecentOperation?.(item.id, item.type, item.vehicleId)}
                  className="flex justify-between items-center group pb-2 last:pb-0 border-b border-slate-50 last:border-0 cursor-pointer hover:bg-slate-50/50 p-2 -mx-2 rounded-2xl transition duration-150"
                >
                  <div className="flex items-center gap-3">
                    <div className={`p-2.5 rounded-xl shrink-0 ${
                      item.type === 'refill' 
                        ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' 
                        : item.type === 'odometer'
                          ? 'bg-amber-50 text-amber-500 border border-amber-100'
                          : 'bg-indigo-50 text-indigo-600 border border-indigo-100'
                    }`}>
                      {item.type === 'refill' ? (
                        <Droplet className="h-4 w-4" />
                      ) : item.type === 'odometer' ? (
                        <Gauge className="h-4 w-4" />
                      ) : (
                        <Wrench className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      {selectedVehicleId === 'all' && v && (
                        <span className="block text-[9px] uppercase font-bold text-indigo-600 bg-indigo-50/70 border border-indigo-100/50 px-1.5 py-0.5 rounded max-w-max mb-1 tracking-wider">
                          {v.name} {v.licensePlate ? `(${v.licensePlate})` : ''}
                        </span>
                      )}
                      <h6 className="text-xs font-bold text-slate-800 group-hover:text-indigo-600 transition">{item.title}</h6>
                      <p className="text-[10px] text-slate-450 font-medium">{item.subtitle} • {formatDate(item.date)}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    {item.amount > 0 && (
                      <span className="text-xs font-black text-slate-900">{formatCurrency(item.amount, preferences.currency)}</span>
                    )}
                    {item.status === 'Scheduled' && (
                      <span className="block text-[8px] font-bold text-amber-600 bg-amber-50 border border-amber-100 px-1 py-0.5 rounded uppercase mt-0.5 max-w-max ml-auto">
                        Pending
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            {combinedTimelineItems.length > visibleOperationsCount && (
              <button
                id="show-more-operations-btn"
                type="button"
                onClick={() => setVisibleOperationsCount(prev => prev + 10)}
                className="w-full py-2.5 bg-slate-50 hover:bg-slate-100 text-indigo-600 text-xs font-bold rounded-xl border border-slate-200 transition cursor-pointer mt-2"
              >
                Show more
              </button>
            )}
          </div>
        )}
      </div>

    </div>
  );
}

function indigoRenAlert(
  expiredCount: number,
  upcomingCount: number,
  isExpanded: boolean,
  onToggleExpand: () => void,
  items: {
    reminder: RenewalReminder;
    vehicle?: Vehicle;
    dueDate: Date;
    diffDays: number;
    isExpired: boolean;
  }[],
  selectedVehicleId: string | 'all',
  onSelectDocument: (reminderId: string) => void
) {
  let borderClass = 'border-transparent';
  let iconClass = 'bg-slate-50 text-slate-400 border border-slate-100';
  let iconAnimationClass = '';
  let messageContent: React.ReactNode = null;

  if (expiredCount === 0 && upcomingCount === 0) {
    borderClass = 'border-transparent bg-slate-50/40';
    iconClass = 'bg-slate-100 text-slate-400 border border-slate-200';
    messageContent = (
      <>
        You have 0 expired document/s and 0 upcoming document expiration/s!
      </>
    );
  } else if (expiredCount > 0) {
    // Red border if there is an expired document (and optionally upcoming)
    borderClass = 'border-red-200 bg-white';
    iconClass = 'bg-red-50 text-red-600 border border-red-100';
    iconAnimationClass = 'animate-pulse';
    if (upcomingCount === 0) {
      messageContent = (
        <>
          You have <strong className="text-red-700">{expiredCount}</strong> {expiredCount > 1 ? 'expired documents' : 'expired document'}!
        </>
      );
    } else {
      messageContent = (
        <>
          You have <strong className="text-red-700">{expiredCount}</strong> {expiredCount > 1 ? 'expired documents' : 'expired document'} and <strong className="text-red-700">{upcomingCount}</strong> {upcomingCount > 1 ? 'upcoming document expirations' : 'upcoming document expiration'}!
        </>
      );
    }
  } else {
    // Orange border if upcoming only (expiredCount is 0, upcomingCount > 0)
    borderClass = 'border-orange-200 bg-white';
    iconClass = 'bg-orange-50 text-orange-600 border border-orange-100';
    iconAnimationClass = 'animate-pulse';
    messageContent = (
      <>
        You have <strong className="text-orange-700">{upcomingCount}</strong> {upcomingCount > 1 ? 'upcoming document expirations' : 'upcoming document expiration'}!
      </>
    );
  }

  return (
    <motion.div 
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className={`border ${borderClass} rounded-2xl p-4 shadow-sm relative overflow-hidden space-y-3`}
      id="urgent-alert-banner"
    >
      <div className="flex items-center gap-3.5">
        <div className={`p-2 rounded-xl shrink-0 ${iconClass}`}>
          <FileText className={`h-4.5 w-4.5 ${iconAnimationClass}`} />
        </div>
        
        <div className="flex-1 min-w-0 text-slate-850 flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h4 className="text-xs font-bold text-slate-900">Document Expiration Alert</h4>
            <p className="text-slate-600 text-[11px] leading-snug font-medium">
              {messageContent}
            </p>
          </div>
          <button 
            id="view-reminders-action-btn"
            type="button"
            onClick={onToggleExpand}
            className="text-xs text-indigo-650 hover:text-indigo-800 font-bold hover:underline shrink-0 flex items-center gap-0.5 transition cursor-pointer self-start md:self-center mt-1 md:mt-0"
          >
            <span>{isExpanded ? 'Hide Documents' : 'View Documents'}</span>
            {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-t border-slate-100 pt-3"
          >
            {items.length === 0 ? (
              <div className="text-center py-4 px-3 bg-slate-50/70 border border-dashed border-slate-200 rounded-xl">
                <p className="text-[11px] font-semibold text-slate-500">
                  No expired or upcoming document expiration.
                </p>
              </div>
            ) : (
              <div className="space-y-2" id="documents-alert-list">
                {items.map(({ reminder, vehicle, diffDays, isExpired }) => (
                  <button
                    key={reminder.id}
                    type="button"
                    onClick={() => onSelectDocument(reminder.id)}
                    className="w-full text-left flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50/80 hover:bg-indigo-50/50 border border-slate-200/80 hover:border-indigo-300 transition cursor-pointer group"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className={`p-1.5 rounded-lg shrink-0 mt-0.5 border ${
                        isExpired
                          ? 'bg-red-50 text-red-600 border-red-100'
                          : 'bg-amber-50 text-amber-600 border-amber-100'
                      }`}>
                        <FileText className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded uppercase tracking-wider border ${
                            isExpired
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}>
                            {isExpired ? 'Expired' : diffDays === 0 ? 'Expires Today' : `Expires in ${diffDays}d`}
                          </span>
                          {selectedVehicleId === 'all' && vehicle && (
                            <span className="text-[9px] font-bold text-indigo-600 bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded uppercase tracking-wider">
                              {vehicle.name}{vehicle.licensePlate ? ` (${vehicle.licensePlate})` : ''}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-slate-900 group-hover:text-indigo-700 transition truncate">
                          {reminder.title}
                        </p>
                        <div className="flex items-center gap-2 flex-wrap text-[10px] font-semibold text-slate-500">
                          <span>Expiration: <strong className="text-slate-700">{formatDate(reminder.dueDate)}</strong></span>
                          {isExpired && (
                            <span className="text-red-600 font-bold">
                              ({Math.abs(diffDays)} {Math.abs(diffDays) === 1 ? 'day' : 'days'} ago)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-indigo-600 transition shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function scheduledServiceAlert(
  overdueCount: number,
  upcomingCount: number,
  isExpanded: boolean,
  onToggleExpand: () => void,
  items: {
    service: MaintenanceLog;
    vehicle?: Vehicle;
    serviceDate: Date | null;
    remainingDistance: number | null;
    isOverdue: boolean;
  }[],
  selectedVehicleId: string | 'all',
  distanceUnit: string,
  onSelectService: (service: MaintenanceLog) => void
) {
  let borderClass = 'border-transparent bg-slate-50/40';
  let iconClass = 'bg-slate-100 text-slate-400 border border-slate-200';
  let iconAnimationClass = '';
  let messageContent: React.ReactNode = (
    <>
      You have 0 overdue service/s and 0 upcoming scheduled service/s!
    </>
  );

  if (overdueCount > 0) {
    borderClass = 'border-red-200 bg-white';
    iconClass = 'bg-red-50 text-red-600 border border-red-100';
    iconAnimationClass = 'animate-pulse';
    messageContent = (
      <>
        You have <strong className="text-red-700">{overdueCount}</strong> overdue service/s and{' '}
        {upcomingCount > 0 ? <strong className="text-red-700">{upcomingCount}</strong> : upcomingCount} upcoming scheduled service/s!
      </>
    );
  } else if (upcomingCount > 0) {
    borderClass = 'border-orange-200 bg-white';
    iconClass = 'bg-orange-50 text-orange-600 border border-orange-100';
    iconAnimationClass = 'animate-pulse';
    messageContent = (
      <>
        You have 0 overdue service/s and <strong className="text-orange-700">{upcomingCount}</strong> upcoming scheduled service/s!
      </>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className={`border ${borderClass} rounded-2xl p-4 shadow-sm relative overflow-hidden space-y-3`}
      id="scheduled-service-alert-banner"
    >
      <div className="flex items-center gap-3.5">
        <div className={`p-2 rounded-xl shrink-0 ${iconClass}`}>
          <Wrench className={`h-4.5 w-4.5 ${iconAnimationClass}`} />
        </div>

        <div className="flex-1 min-w-0 text-slate-850 flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h4 className="text-xs font-bold text-slate-900">Scheduled Service Alert</h4>
            <p className="text-slate-600 text-[11px] leading-snug font-medium">
              {messageContent}
            </p>
          </div>
          <button
            id="view-services-action-btn"
            type="button"
            onClick={onToggleExpand}
            className="text-xs text-indigo-650 hover:text-indigo-800 font-bold hover:underline shrink-0 flex items-center gap-0.5 transition cursor-pointer self-start md:self-center mt-1 md:mt-0"
          >
            <span>{isExpanded ? 'Hide Services' : 'View Services'}</span>
            {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-t border-slate-100 pt-3"
          >
            {items.length === 0 ? (
              <div className="text-center py-4 px-3 bg-slate-50/70 border border-dashed border-slate-200 rounded-xl">
                <p className="text-[11px] font-semibold text-slate-500">
                  No overdue or upcoming scheduled services.
                </p>
              </div>
            ) : (
              <div className="space-y-2" id="scheduled-services-alert-list">
                {items.map(({ service, vehicle, remainingDistance, isOverdue }) => (
                  <button
                    key={service.id}
                    type="button"
                    onClick={() => onSelectService(service)}
                    className="w-full text-left flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50/80 hover:bg-indigo-50/50 border border-slate-200/80 hover:border-indigo-300 transition cursor-pointer group"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className={`p-1.5 rounded-lg shrink-0 mt-0.5 border ${
                        isOverdue
                          ? 'bg-red-50 text-red-600 border-red-100'
                          : 'bg-amber-50 text-amber-600 border-amber-100'
                      }`}>
                        <Calendar className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded uppercase tracking-wider border ${
                            isOverdue
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}>
                            {isOverdue ? 'Overdue' : 'Scheduled'}
                          </span>
                          {selectedVehicleId === 'all' && vehicle && (
                            <span className="text-[9px] font-bold text-indigo-600 bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded uppercase tracking-wider">
                              {vehicle.name}{vehicle.licensePlate ? ` (${vehicle.licensePlate})` : ''}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-slate-900 group-hover:text-indigo-700 transition truncate">
                          {service.serviceType || service.title}
                        </p>
                        <div className="flex items-center gap-2 flex-wrap text-[10px] font-semibold text-slate-500">
                          {service.date && (
                            <span>Due: <strong className="text-slate-700">{formatDate(service.date)}</strong></span>
                          )}
                          {service.date && service.odometer > 0 && <span className="text-slate-300">•</span>}
                          {service.odometer > 0 && (
                            <span>
                              Target: <strong className="text-slate-700">{service.odometer.toLocaleString()} {distanceUnit}</strong>
                              {remainingDistance !== null && (
                                <span className={`ml-1 ${remainingDistance < 0 ? 'text-red-600 font-bold' : 'text-slate-400'}`}>
                                  ({remainingDistance < 0
                                    ? `${Math.abs(remainingDistance).toLocaleString()} ${distanceUnit} past`
                                    : `${remainingDistance.toLocaleString()} ${distanceUnit} left`})
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-indigo-600 transition shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
