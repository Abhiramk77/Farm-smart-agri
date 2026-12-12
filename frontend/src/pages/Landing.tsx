import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ROLES } from '../data/mockData';
import { useAuth } from '../context/AuthContext';
import { CheckCircle2, UserPlus, LogIn } from 'lucide-react';

export function Landing() {
  const navigate = useNavigate();
  const { setPendingRole, user, logout } = useAuth();
  const [selectedRole, setSelectedRole] = useState<string | null>(null);

  const handleSelectRole = (roleId: string) => {
    setSelectedRole(roleId);
    const targetRole = roleId === 'buyer' ? 'buyer' : 'farmer';
    if (roleId === 'buyer') {
      setPendingRole('buyer');
    } else {
      setPendingRole('farmer', roleId as any);
    }
    if (user && user.role !== targetRole) {
      logout();
    }
  };

  const handleCreateAccount = () => {
    if (selectedRole) {
      const targetRole = selectedRole === 'buyer' ? 'buyer' : 'farmer';
      if (selectedRole === 'buyer') {
        setPendingRole('buyer');
      } else {
        setPendingRole('farmer', selectedRole as any);
      }
      if (user && user.role !== targetRole) {
        logout();
      }
      navigate('/signup');
    } else {
      navigate('/signup');
    }
  };

  const handleLoginClick = () => {
    if (selectedRole) {
      const targetRole = selectedRole === 'buyer' ? 'buyer' : 'farmer';
      if (selectedRole === 'buyer') {
        setPendingRole('buyer');
      } else {
        setPendingRole('farmer', selectedRole as any);
      }
      if (user && user.role !== targetRole) {
        logout();
      }
    }
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-950 flex flex-col text-white">
      {/* Header */}
      <header className="p-4 sm:p-6 flex justify-between items-center bg-black/20 backdrop-blur-md border-b border-emerald-800/40">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl overflow-hidden border border-emerald-400/30 shadow-md">
            <img src="farmer_buyer_logo.png" alt="FarmConnect Logo" className="w-full h-full object-cover" />
          </div>
          <span className="font-extrabold text-xl sm:text-2xl text-emerald-300 tracking-tight">
            FarmConnect
          </span>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={handleLoginClick}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-100 font-semibold text-xs sm:text-sm transition-all border border-white/15"
          >
            <LogIn size={16} />
            Login
          </button>
          <button
            onClick={handleCreateAccount}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold text-xs sm:text-sm transition-all shadow-md"
          >
            <UserPlus size={16} />
            Sign Up
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl mx-auto px-4 py-8 sm:py-12 w-full flex flex-col justify-center">
        <div className="text-center mb-8 sm:mb-12">
          <span className="inline-block px-3.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-semibold uppercase tracking-wider mb-3">
            Direct Farmer & Buyer Marketplace
          </span>
          <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight mb-3">
            Welcome to FarmConnect
          </h1>
          <p className="text-sm sm:text-base text-emerald-100/80 max-w-2xl mx-auto leading-relaxed">
            Select your account role to get started with direct agricultural contract trading and order management.
          </p>
        </div>

        {/* Role Cards Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-5">
          {ROLES.map((role, index) => {
            const isSelected = selectedRole === role.id;
            return (
              <motion.div
                key={role.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.08 }}
                onClick={() => handleSelectRole(role.id)}
                className={`relative cursor-pointer rounded-2xl overflow-hidden bg-emerald-900/40 border transition-all duration-200 group ${
                  isSelected
                    ? 'border-emerald-400 ring-4 ring-emerald-400/30 scale-[1.03] shadow-xl'
                    : 'border-white/10 hover:border-white/30 hover:scale-[1.01]'
                }`}
              >
                <div className="aspect-[4/5] relative">
                  <img
                    src={role.image}
                    alt={role.name}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

                  {isSelected && (
                    <div className="absolute top-2.5 right-2.5 bg-emerald-500 rounded-full text-emerald-950 p-1 shadow-lg">
                      <CheckCircle2 size={20} className="fill-current" />
                    </div>
                  )}

                  <div className="absolute bottom-0 left-0 right-0 p-3 sm:p-4">
                    <h3 className="text-white font-bold text-sm sm:text-base leading-tight">
                      {role.name}
                    </h3>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Action Buttons */}
        <div className="mt-10 flex flex-col sm:flex-row justify-center items-center gap-3 max-w-md mx-auto w-full">
          <button
            onClick={handleCreateAccount}
            className={`w-full sm:flex-1 py-3.5 px-6 rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all shadow-lg ${
              selectedRole
                ? 'bg-emerald-500 hover:bg-emerald-400 text-emerald-950 cursor-pointer shadow-emerald-500/25'
                : 'bg-emerald-500/80 hover:bg-emerald-400 text-emerald-950 cursor-pointer'
            }`}
          >
            <UserPlus size={18} />
            Create Account
          </button>
          <button
            onClick={handleLoginClick}
            className="w-full sm:flex-1 py-3.5 px-6 rounded-2xl font-bold text-sm sm:text-base bg-white/10 hover:bg-white/20 text-white border border-white/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <LogIn size={18} />
            Sign In / Login
          </button>
        </div>
      </main>
    </div>
  );
}