import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { TrendingUp, Calendar, IndianRupee, ChevronRight, Loader2, CheckCircle2, X } from 'lucide-react';
import { contractService, Contract, sanitizeContract } from '../../api/services';
import { useAuth } from '../../context/AuthContext';

const CATEGORY_NAMES: Record<string, string> = {
  poultry: 'Poultry',
  agriculture: 'Agriculture',
  dairy: 'Dairy',
  aquaculture: 'Aquaculture',
};

const STAGE_LABELS: Record<string, { label: string; desc: string; icon: string }> = {
  planting: { label: 'Planting', desc: 'Crops sown and initial setup', icon: '🟢' },
  growing: { label: 'Growing', desc: 'Crops developing under care', icon: '🌿' },
  harvesting: { label: 'Harvesting', desc: 'Crops being harvested', icon: '🌾' },
  ready: { label: 'Ready', desc: 'Packed and prepared for delivery', icon: '📦' },
  delivered: { label: 'Delivered', desc: 'Handed over to buyer (Completed)', icon: '🚚' },
};

export function FarmerDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [activeContracts, setActiveContracts] = useState<Contract[]>([]);
  const [myListings, setMyListings] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Stage Modal state
  const [selectedContractForUpdate, setSelectedContractForUpdate] = useState<Contract | null>(null);
  const [updatingStage, setUpdatingStage] = useState<string>('');
  const [isUpdatingProgress, setIsUpdatingProgress] = useState(false);

  const stages = ['planting', 'growing', 'harvesting', 'ready', 'delivered'];

  // Determine category (poultry, agriculture, dairy, aquaculture)
  const farmerCategory = user?.category || localStorage.getItem('mock_category') || 'poultry';
  const categoryLabel = CATEGORY_NAMES[farmerCategory] || (farmerCategory ? farmerCategory.charAt(0).toUpperCase() + farmerCategory.slice(1) : 'Farmer');

  useEffect(() => {
    let unsubscribe: (() => void) | null = null;

    const userId = user?.id || localStorage.getItem('mock_user_id') || '';
    const userName = user?.name || localStorage.getItem('mock_user_name') || '';
    const userEmail = user?.email || localStorage.getItem('mock_user_email') || '';

    const loadFarmerContracts = (data: Contract[]) => {
      const sanitizedData = (data || []).map(sanitizeContract);
      const acceptedIdsKey = `accepted_contracts_${userId}`;
      const myAcceptedIds: string[] = JSON.parse(
        localStorage.getItem(acceptedIdsKey) || '[]'
      );

      const activeOnly = sanitizedData.filter((c) => {
        const isAccepted = c.status === 'active' || c.status === 'completed';
        if (!isAccepted) return false;

        const matchesFarmerId = c.farmerId && (c.farmerId === userId || c.farmerId === userEmail);
        const matchesFarmerName = c.farmerName && c.farmerName.toLowerCase() === userName.toLowerCase();
        const isLocallyAccepted = myAcceptedIds.includes(c.id);

        if (c.farmerId || c.farmerName) {
          return matchesFarmerId || matchesFarmerName || isLocallyAccepted;
        }
        return isLocallyAccepted;
      });

      setActiveContracts(activeOnly);
      setIsLoading(false);
    };

    contractService
      .getContracts()
      .then((data) => loadFarmerContracts(data))
      .catch((err) => {
        console.error('Failed to fetch contracts', err);
        setActiveContracts([]);
      })
      .finally(() => {
        const userId = user?.id || localStorage.getItem('mock_user_id') || 'unknown';
        const localListings = JSON.parse(
          localStorage.getItem(`farmer_listings_${userId}`) ||
          localStorage.getItem('farmer_listings') ||
          '[]'
        );
        const sanitizedListings = localListings.map((item: any) => ({
          ...item,
          price: item.price ? item.price.replace(/\$/g, '₹') : '',
        }));
        setMyListings(sanitizedListings);
        setIsLoading(false);
      });

    // Real-time subscription for live Android & Web sync
    unsubscribe = contractService.subscribeUserOrders((updatedOrders) => {
      loadFarmerContracts(updatedOrders);
    });

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [user, farmerCategory]);

  const handleOpenUpdateModal = (e: React.MouseEvent, contract: Contract) => {
    e.stopPropagation();
    setSelectedContractForUpdate(contract);
    setUpdatingStage(contract.progress || 'planting');
  };

  const handleSaveStageUpdate = async (stage: string) => {
    if (!selectedContractForUpdate) return;
    setIsUpdatingProgress(true);
    try {
      await contractService.updateProgress(selectedContractForUpdate.id, stage);
      setActiveContracts((prev) =>
        prev.map((c) =>
          c.id === selectedContractForUpdate.id
            ? { ...c, progress: stage as any, status: stage === 'delivered' ? 'completed' : c.status }
            : c
        )
      );
      setSelectedContractForUpdate(null);
    } catch (err) {
      console.error('Failed to update stage:', err);
      alert('Failed to update stage progress.');
    } finally {
      setIsUpdatingProgress(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 text-primary animate-spin" />
      </div>
    );
  }

  // Filter active contracts to only those matching this farmer's category
  const filteredActiveContracts = farmerCategory
    ? activeContracts.filter(c => c.category === farmerCategory)
    : activeContracts;

  // Split into ongoing active contracts vs completed contracts
  const ongoingContracts = filteredActiveContracts.filter(
    (c) => c.status === 'active' && c.progress !== 'delivered'
  );
  const completedContracts = filteredActiveContracts.filter(
    (c) => c.status === 'completed' || c.progress === 'delivered'
  );

  // Filter farmer listings to match category
  const filteredListings = farmerCategory
    ? myListings.filter(l => l.category === farmerCategory)
    : myListings;

  const calcContractValue = (c: Contract) => {
    if (!c) return 0;
    if (c.totalPrice && c.totalPrice !== 'TBD' && c.totalPrice !== '₹0') {
      const cleaned = c.totalPrice.replace(/\$/g, '').replace(/,/g, '');
      const match = cleaned.match(/[\d.]+/);
      if (match) {
        const val = parseFloat(match[0]);
        if (!isNaN(val) && val > 0) return val;
      }
    }
    const qtyMatch = (c.quantity || '').replace(/,/g, '').match(/[\d.]+/);
    const priceMatch = (c.price || '').replace(/,/g, '').match(/[\d.]+/);
    const qty = qtyMatch ? parseFloat(qtyMatch[0]) : 1;
    const prc = priceMatch ? parseFloat(priceMatch[0]) : 0;
    return qty * prc;
  };

  const totalIncome = filteredActiveContracts.reduce(
    (acc, curr) => acc + calcContractValue(curr),
    0
  );

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto pb-24">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {categoryLabel} Farmer Dashboard
          </h1>
          <p className="text-gray-500">
            Track your active {categoryLabel.toLowerCase()} contracts, ongoing production, and completed orders.
          </p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 text-red-600 p-4 rounded-xl mb-8 border border-red-100">
          {error}
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-primary text-white p-6 rounded-2xl shadow-md relative overflow-hidden">
          <div className="absolute -right-4 -top-4 opacity-10">
            <IndianRupee size={100} />
          </div>
          <p className="text-primary-light font-medium mb-1">
            Total Earned Income
          </p>
          <p className="text-3xl font-bold">₹{totalIncome.toLocaleString()}</p>
          <p className="text-sm mt-4 text-white/80">
            {totalIncome === 0
              ? `Accept a buyer ${categoryLabel.toLowerCase()} contract to start earning`
              : `Updated across ${filteredActiveContracts.length} contract(s)`}
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
          <div className="w-10 h-10 bg-green-100 text-green-600 rounded-xl flex items-center justify-center mb-3">
            <TrendingUp size={20} />
          </div>
          <p className="text-gray-500 font-medium mb-1">Est. Profit</p>
          <p className="text-2xl font-bold text-gray-900">
            ₹{(totalIncome * 0.75).toLocaleString()}
          </p>
          <p className="text-sm mt-2 text-green-600 font-medium">
            {totalIncome === 0 ? 'No active contracts' : '+75% Margin'}
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
          <div className="w-10 h-10 bg-blue-100 text-blue-600 rounded-xl flex items-center justify-center mb-3">
            <Calendar size={20} />
          </div>
          <p className="text-gray-500 font-medium mb-1">Active Contracts</p>
          <p className="text-2xl font-bold text-gray-900">
            {ongoingContracts.length}
          </p>
          <p className="text-sm mt-2 text-blue-600 font-medium">
            {ongoingContracts.length > 0 ? 'In Progress' : 'None in progress'}
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
          <div className="w-10 h-10 bg-emerald-100 text-emerald-700 rounded-xl flex items-center justify-center mb-3">
            <CheckCircle2 size={20} />
          </div>
          <p className="text-gray-500 font-medium mb-1">Completed Contracts</p>
          <p className="text-2xl font-bold text-gray-900">
            {completedContracts.length}
          </p>
          <p className="text-sm mt-2 text-emerald-600 font-medium">
            {completedContracts.length > 0 ? 'Delivered & Paid' : '0 Delivered'}
          </p>
        </div>
      </div>

      {/* My Listings */}
      {filteredListings.length > 0 && (
        <div className="mb-12">
          <h2 className="text-xl font-bold text-gray-900 mb-4">
            My Active {categoryLabel} Listings
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredListings.map((listing) => (
              <div
                key={listing.id}
                className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 relative overflow-hidden group"
              >
                <div className="absolute top-0 right-0 bg-green-500 text-white text-xs font-bold px-3 py-1 rounded-bl-xl">
                  Listed
                </div>
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900">
                      {listing.product}
                    </h3>
                    <p className="text-sm text-gray-500 capitalize">
                      {listing.category}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-primary">
                      {listing.price?.replace(/\$/g, '₹')}
                    </p>
                    <p className="text-xs text-gray-500">{listing.quantity}</p>
                  </div>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-500">
                    Available: {listing.availableDate || 'TBD'}
                  </span>
                  <button
                    className="text-gray-400 hover:text-red-500 transition-colors"
                    onClick={() => {
                      const newListings = myListings.filter(
                        (l) => l.id !== listing.id
                      );
                      setMyListings(newListings);
                      localStorage.setItem(
                        'farmer_listings',
                        JSON.stringify(newListings)
                      );
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Production (Ongoing Contracts) */}
      <h2 className="text-xl font-bold text-gray-900 mb-4 flex items-center justify-between">
        <span>Active Production (Ongoing {categoryLabel} Contracts)</span>
        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
          {ongoingContracts.length} Ongoing
        </span>
      </h2>
      <div className="space-y-4 mb-12">
        {ongoingContracts.map((contract) => {
          const currentStageIndex = stages.indexOf(
            contract.progress || 'planting'
          );
          return (
            <div
              key={contract.id}
              onClick={() => navigate(`/farmer/contract/${contract.id}`)}
              className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 cursor-pointer hover:border-primary hover:shadow-md transition-all group"
            >
              <div className="flex justify-between items-start mb-6">
                <div className="flex items-center gap-4">
                  <img
                    src={contract.productImage}
                    alt={contract.product}
                    className="w-16 h-16 rounded-xl object-cover"
                  />

                  <div>
                    <h3 className="text-lg font-bold text-gray-900 group-hover:text-primary transition-colors">
                      {contract.product} for {contract.buyerName}
                    </h3>
                    <p className="text-sm text-gray-500">
                      {contract.quantity} • Current Stage: <span className="font-bold capitalize text-emerald-700">{contract.progress || 'Planting'}</span>
                    </p>
                  </div>
                </div>
                <button
                  onClick={(e) => handleOpenUpdateModal(e, contract)}
                  className="px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white rounded-xl font-bold text-xs transition-all flex items-center gap-1 shadow-xs border border-emerald-200"
                >
                  Update Stage <ChevronRight size={14} />
                </button>
              </div>

              {/* Stepper */}
              <div className="relative pt-2">
                <div className="absolute top-1/2 left-0 w-full h-1 bg-gray-100 -translate-y-1/2 rounded-full z-0"></div>
                <div
                  className="absolute top-1/2 left-0 h-1 bg-primary -translate-y-1/2 rounded-full z-0 transition-all duration-500"
                  style={{
                    width: `${(currentStageIndex / (stages.length - 1)) * 100}%`,
                  }}
                ></div>

                <div className="relative z-10 flex justify-between">
                  {stages.map((stage, index) => {
                    const isCompleted = index <= currentStageIndex;
                    const isCurrent = index === currentStageIndex;
                    return (
                      <div
                        key={stage}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSaveStageUpdate(stage);
                        }}
                        className="flex flex-col items-center cursor-pointer group/step"
                        title={`Click to set stage to ${stage}`}
                      >
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all ${
                            isCompleted
                              ? 'bg-primary border-primary text-white scale-105'
                              : 'bg-white border-gray-300 text-gray-300 group-hover/step:border-primary'
                          } ${isCurrent ? 'ring-4 ring-primary/20 font-extrabold' : ''}`}
                        >
                          {isCompleted ? '✓' : index + 1}
                        </div>
                        <span
                          className={`text-xs mt-2 font-medium capitalize hidden sm:block ${
                            isCurrent
                              ? 'text-primary font-bold'
                              : isCompleted
                              ? 'text-gray-700'
                              : 'text-gray-400'
                          }`}
                        >
                          {stage}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
        {ongoingContracts.length === 0 && (
          <div className="text-center py-10 bg-white rounded-2xl border border-dashed border-gray-200">
            <div className="w-12 h-12 bg-blue-50 rounded-full flex items-center justify-center mx-auto mb-3">
              <Calendar className="text-blue-500" size={22} />
            </div>
            <p className="text-gray-700 font-semibold mb-1 text-sm">
              No ongoing {categoryLabel.toLowerCase()} contracts in progress
            </p>
            <p className="text-gray-400 text-xs mb-4">
              Accept buyer contracts from the Marketplace to start new crop production.
            </p>
            <Link
              to="/farmer/marketplace"
              className="inline-block bg-primary text-white px-4 py-2 rounded-xl font-medium hover:bg-primary-dark transition-colors text-xs"
            >
              Browse Marketplace
            </Link>
          </div>
        )}
      </div>

      {/* Completed Contracts Section */}
      <h2 className="text-xl font-bold text-gray-900 mb-4 flex items-center justify-between">
        <span>Completed Contracts ({categoryLabel})</span>
        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
          {completedContracts.length} Completed
        </span>
      </h2>
      <div className="space-y-4">
        {completedContracts.map((contract) => (
          <div
            key={contract.id}
            onClick={() => navigate(`/farmer/contract/${contract.id}`)}
            className="bg-white p-6 rounded-2xl shadow-sm border border-emerald-100 cursor-pointer hover:border-emerald-500 transition-all group relative overflow-hidden"
          >
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center gap-4">
                <img
                  src={contract.productImage}
                  alt={contract.product}
                  className="w-16 h-16 rounded-xl object-cover"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-gray-900 group-hover:text-primary transition-colors">
                      {contract.product} for {contract.buyerName}
                    </h3>
                    <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
                      <CheckCircle2 size={12} /> Delivered
                    </span>
                  </div>
                  <p className="text-sm text-gray-500 mt-1">
                    Quantity: {contract.quantity} • Value: <span className="font-bold text-emerald-700">{contract.totalPrice || contract.price}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate('/farmer/feedback');
                  }}
                  className="px-3 py-1 bg-amber-50 text-amber-700 hover:bg-amber-500 hover:text-white rounded-xl font-bold text-xs transition-all flex items-center gap-1 border border-amber-200 shadow-xs"
                >
                  Rate & Review ⭐
                </button>
                <button className="text-emerald-700 font-medium text-xs hover:underline flex items-center gap-1">
                  View Details <ChevronRight size={14} />
                </button>
              </div>
            </div>

            {/* Stepper (100% Completed) */}
            <div className="relative pt-2">
              <div className="absolute top-1/2 left-0 w-full h-1 bg-emerald-500 -translate-y-1/2 rounded-full z-0"></div>
              <div className="relative z-10 flex justify-between">
                {stages.map((stage) => (
                  <div key={stage} className="flex flex-col items-center">
                    <div className="w-6 h-6 rounded-full bg-emerald-600 border-2 border-emerald-600 text-white flex items-center justify-center text-xs font-bold shadow-xs">
                      ✓
                    </div>
                    <span className="text-xs mt-2 font-medium capitalize text-emerald-800 hidden sm:block">
                      {stage}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
        {completedContracts.length === 0 && (
          <div className="text-center py-8 bg-gray-50/50 rounded-2xl border border-dashed border-gray-200">
            <p className="text-gray-500 text-sm font-medium">No completed contracts yet.</p>
          </div>
        )}
      </div>

      {/* Stage Update Modal */}
      {selectedContractForUpdate && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn"
          onClick={() => setSelectedContractForUpdate(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100 relative space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <img
                  src={selectedContractForUpdate.productImage}
                  alt={selectedContractForUpdate.product}
                  className="w-10 h-10 rounded-xl object-cover"
                />
                <div>
                  <h3 className="font-bold text-gray-900 text-base">
                    Update Production Stage
                  </h3>
                  <p className="text-xs text-gray-500">
                    {selectedContractForUpdate.product} • {selectedContractForUpdate.buyerName}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedContractForUpdate(null)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Select Current Stage
              </label>
              <div className="space-y-2">
                {stages.map((stg) => {
                  const info = STAGE_LABELS[stg] || { label: stg, desc: '', icon: '📌' };
                  const isSelected = updatingStage === stg;
                  return (
                    <button
                      key={stg}
                      type="button"
                      onClick={() => setUpdatingStage(stg)}
                      className={`w-full flex items-center justify-between p-3 rounded-2xl border text-left transition-all ${
                        isSelected
                          ? 'bg-emerald-50 border-emerald-600 text-emerald-900 font-bold shadow-xs ring-1 ring-emerald-500/30'
                          : 'bg-gray-50/70 border-gray-200 text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-lg">{info.icon}</span>
                        <div>
                          <p className="text-sm font-bold capitalize">{info.label}</p>
                          <p className="text-xs text-gray-500 font-normal">{info.desc}</p>
                        </div>
                      </div>
                      {isSelected && <CheckCircle2 className="text-emerald-600 shrink-0" size={18} />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedContractForUpdate(null)}
                className="flex-1 py-3 border border-gray-200 text-gray-700 font-semibold rounded-2xl text-sm hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isUpdatingProgress}
                onClick={() => handleSaveStageUpdate(updatingStage)}
                className="flex-1 py-3 bg-emerald-600 text-white font-bold rounded-2xl text-sm hover:bg-emerald-700 disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {isUpdatingProgress ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Saving...
                  </>
                ) : (
                  'Save & Update Stage'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}