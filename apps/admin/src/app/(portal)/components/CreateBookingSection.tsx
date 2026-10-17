'use client';

import React, { useState, useEffect, useCallback, Suspense, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { shipmentsApi, pricingApi, adminApi, deliveryPartnersApi, CourierOption, ShipmentCreate, UserOut, DeliveryPartner } from '@/lib/api';
import {
  Loader2, CheckCircle, Package, MapPin, User, Phone, Mail,
  Globe, AlertCircle, Check, RefreshCw, Copy, PlusCircle, ArrowRight,
  Zap, CheckCircle2, Search, FileText, Receipt, DollarSign, Truck,
  Trash2, Plus, ShieldCheck, Calendar, Info, Layers, ChevronDown, ChevronUp,
  Plane, Sparkles, Tag as TagIcon
} from 'lucide-react';
import { cn, Button } from '@uniex/shared-ui';
import { TONES, IconChip, Tag, type Tone } from './crm/CrmDashboardPanels';
import {
  lookupIndianPincode,
  lookupGlobalPincode,
  validateIndianCity,
  validateIndianState,
  validateIndianPhone,
  validateEmail,
  INDIAN_STATES
} from '@/lib/pincode';
import {
  validateFullName,
  validatePhone,
  validateRequiredText,
  validatePositiveNumber,
  validatePincode,
  COUNTRY_DIAL_CODES,
  getPhonePlaceholder
} from '@/lib/validation';
import SearchableCountrySelect from './SearchableCountrySelect';
import PageIntro from './PageIntro';

const CARGO_CATEGORIES = [
  { value: 'documents', label: 'Documents & Printed Papers', desc: 'Passports, legal contracts, certificates' },
  { value: 'parcel', label: 'Commercial Sample / Parcel', desc: 'B2B export samples, trade goods' },
  { value: 'food', label: 'Homemade Food Items & Sweets', desc: 'Packaged dry snacks, spices, sweets' },
  { value: 'medicines', label: 'Prescription Medicines (Form 12B)', desc: 'Doctor Rx certified medicines' },
  { value: 'electronics', label: 'Electronics & Batteries', desc: 'Hardware, battery devices' },
  { value: 'cosmetics', label: 'Cosmetics, Powders & Liquids', desc: 'Personal care, powders, toiletries' },
  { value: 'garments', label: 'Readymade Garments & Textiles', desc: 'Fabrics, clothing, fashion wear' },
  { value: 'excess_baggage', label: 'Personal Effects & Baggage', desc: 'Relocation items, personal belongings' },
];

export interface PieceItem {
  childAwb: string;
  actualWeight: string;
  pieces: string;
  length: string;
  width: string;
  height: string;
  volumetricWeight: string;
  chargeWeight: string;
}

export interface PerformaItem {
  boxNo: string;
  package: string;
  description: string;
  hsCode: string;
  quantity: string;
  weight: string;
  unit: string;
  rate: string;
  amount: string;
  igstPercent: string;
  igstAmount: string;
}

function CreateBookingInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [copiedBooking, setCopiedBooking] = useState(false);

  // Form Data State
  const [formData, setFormData] = useState({
    // Account details
    customer_id: searchParams?.get('customer_id') ? Number(searchParams.get('customer_id')) : undefined as number | undefined,
    book_date: searchParams?.get('book_date') || new Date().toISOString().slice(0, 10),
    booking_time: searchParams?.get('booking_time') || new Date().toTimeString().slice(0, 5).replace(':', ''),
    client_name: searchParams?.get('client_name') || 'Direct Walk-in / Retail',
    client_code: searchParams?.get('client_code') || 'WALK-IN',
    credit_limit: searchParams?.get('credit_limit') || '0',
    credit_used: searchParams?.get('credit_used') || '0',
    credit_balance: searchParams?.get('credit_balance') || '0',

    // Shipper details
    sender_origin: searchParams?.get('sender_origin') || searchParams?.get('origin') || '',
    sender_origin_code: searchParams?.get('sender_origin_code') || '',
    sender_company: searchParams?.get('sender_company') || '',
    sender_name: searchParams?.get('sender_name') || searchParams?.get('name') || '',
    sender_address: searchParams?.get('sender_address') || '',
    sender_address_2: searchParams?.get('sender_address_2') || '',
    sender_pincode: searchParams?.get('sender_pincode') || '',
    sender_city: searchParams?.get('sender_city') || '',
    sender_state: searchParams?.get('sender_state') || '',
    sender_telephone: searchParams?.get('sender_telephone') || '',
    sender_phone: searchParams?.get('sender_phone') || searchParams?.get('phone') || '',
    sender_email: searchParams?.get('sender_email') || searchParams?.get('email') || '',
    sender_country: 'INDIA',
    sender_iec_no: searchParams?.get('sender_iec_no') || '',
    sender_document_type: 'PAN',
    sender_document_no: '',

    // Consignee details
    receiver_destination: searchParams?.get('receiver_destination') || searchParams?.get('destination') || '',
    receiver_destination_code: searchParams?.get('receiver_destination_code') || '',
    receiver_company: searchParams?.get('receiver_company') || '',
    receiver_name: searchParams?.get('receiver_name') || '',
    receiver_address: searchParams?.get('receiver_address') || '',
    receiver_address_2: searchParams?.get('receiver_address_2') || '',
    receiver_country: searchParams?.get('receiver_country') || searchParams?.get('country') || 'United States',
    receiver_pincode: searchParams?.get('receiver_pincode') || '',
    receiver_city: searchParams?.get('receiver_city') || '',
    receiver_state: searchParams?.get('receiver_state') || '',
    receiver_telephone: searchParams?.get('receiver_telephone') || '',
    receiver_phone: searchParams?.get('receiver_phone') || '',
    receiver_email: searchParams?.get('receiver_email') || '',
    receiver_iec_no: '',
    receiver_document_type: 'PASSPORT',
    receiver_document_no: '',

    // Services details
    category: searchParams?.get('category') || 'documents',
    shipment_value: searchParams?.get('shipment_value') || '',
    shipment_currency: 'INR',
    pieces: searchParams?.get('pieces') || '1',
    pieces_type: 'DOX',
    actual_weight: searchParams?.get('weight') || searchParams?.get('actual_weight') || '1',
    length: searchParams?.get('length') || '',
    width: searchParams?.get('width') || '',
    height: searchParams?.get('height') || '',
    commercial: false,
    oda: false,
    medical_charges: false,

    // Manifest GST / Commercial invoice details
    csb_type: 'CSB 4',
    invoice_date: new Date().toISOString().slice(0, 10),
    term_of_invoice: 'FOB',
    department_no: '',
    gst_invoice: false,
    invoice_no: '',
    export_reason: 'UNSOLICITED GIFT - NOT FOR SALE',
    format: 'STANDARD',

    // Charge details
    contract_charges: '0.00',
    other_charges: '0.00',
    surcharge: '0.00',
    igst: '0.00',
    cgst: '0.00',
    sgst: '0.00',

    // Shipment / Dispatch details
    payment_type: 'CASH (SOA)',
    reference_no: '',
    content: 'Export documents and business correspondence',
    instruction: 'Handle with care. Deliver directly to consignee address.',
  });

  // Pieces List State
  const [piecesList, setPiecesList] = useState<PieceItem[]>([]);
  const [newPiece, setNewPiece] = useState<PieceItem>({
    childAwb: '',
    actualWeight: '',
    pieces: '1',
    length: '',
    width: '',
    height: '',
    volumetricWeight: '0',
    chargeWeight: '0'
  });

  // Performa List State
  const [performaList, setPerformaList] = useState<PerformaItem[]>([]);
  const [newPerforma, setNewPerforma] = useState<PerformaItem>({
    boxNo: '1',
    package: 'Box',
    description: '',
    hsCode: '',
    quantity: '1',
    weight: '1',
    unit: 'PCS',
    rate: '0',
    amount: '0',
    igstPercent: '18',
    igstAmount: '0'
  });

  // Collapsible section toggles
  const [showManifestSection, setShowManifestSection] = useState(true);
  const [showChargeSection, setShowChargeSection] = useState(true);

  // Field Validation Errors
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [validationError, setValidationError] = useState('');

  // Pincode lookup state for sender
  const [pincodeLoading, setPincodeLoading] = useState(false);
  const [pincodeSuccess, setPincodeSuccess] = useState('');
  const [pincodeError, setPincodeError] = useState('');

  // Postal lookup state for receiver
  const [receiverPincodeLoading, setReceiverPincodeLoading] = useState(false);
  const [receiverPincodeSuccess, setReceiverPincodeSuccess] = useState('');
  const [receiverPincodeError, setReceiverPincodeError] = useState('');

  // Registered Customer Roster for quick account linking
  const [registeredCustomers, setRegisteredCustomers] = useState<UserOut[]>([]);
  useEffect(() => {
    let active = true;
    adminApi.getUsers(0, 100)
      .then(users => {
        if (active && Array.isArray(users)) {
          setRegisteredCustomers(users.filter(u => u.role === 'customer' || !u.role?.includes('admin')));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Courier Rates & Vendor Selection
  const [options, setOptions] = useState<CourierOption[]>([]);
  const [serviceTiers, setServiceTiers] = useState<CourierOption[]>([]);
  const [deliveryPartners, setDeliveryPartners] = useState<DeliveryPartner[]>([]);
  const [selectedServiceTier, setSelectedServiceTier] = useState<string>('ALL');
  const [selectedVendorCode, setSelectedVendorCode] = useState<string>('AUTO');
  const [selectedOption, setSelectedOption] = useState<CourierOption | null>(null);
  const [bookingSuccess, setBookingSuccess] = useState('');

  // Fetch Delivery Partners
  useEffect(() => {
    let active = true;
    deliveryPartnersApi.list()
      .then(partners => {
        if (active && Array.isArray(partners)) {
          setDeliveryPartners(partners);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Derived available vendor list from active quotes & registered partners
  const availableVendors = useMemo(() => {
    const map = new Map<string, string>();
    options.forEach(opt => {
      const code = (opt.carrier_code || opt.courier_name || '').toUpperCase();
      const name = opt.courier_name || code;
      if (code && !map.has(code)) map.set(code, name);
    });
    deliveryPartners.forEach(dp => {
      const code = ((dp as any).carrier_code || dp.code || '').toUpperCase();
      const name = dp.name || code;
      if (code && !map.has(code)) map.set(code, name);
    });
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [options, deliveryPartners]);

  // Filter options based on chosen service tier and chosen vendor
  const filteredOptions = useMemo(() => {
    return options.filter(opt => {
      if (selectedServiceTier !== 'ALL') {
        const tier = (opt.service_tier || '').toUpperCase();
        if (tier !== selectedServiceTier) return false;
      }
      if (selectedVendorCode !== 'AUTO') {
        const cCode = (opt.carrier_code || opt.courier_name || '').toUpperCase();
        if (cCode !== selectedVendorCode.toUpperCase()) return false;
      }
      return true;
    });
  }, [options, selectedServiceTier, selectedVendorCode]);

  // Update Field Handler
  const updateField = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors(prev => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
      // Clear main banner if no errors remain
      if (Object.keys(fieldErrors).length <= 1) {
        setValidationError('');
      }
    }
  };

  // Sender Indian PIN code auto-lookup
  useEffect(() => {
    const pin = (formData.sender_pincode || '').trim().replace(/\D/g, '');
    if (pin.length === 6) {
      let active = true;
      setPincodeLoading(true);
      setPincodeError('');
      setPincodeSuccess('');

      lookupIndianPincode(pin)
        .then(result => {
          if (!active) return;
          if (result.valid) {
            setFormData(prev => ({
              ...prev,
              sender_city: result.city || prev.sender_city,
              sender_state: result.state || prev.sender_state,
              sender_origin: prev.sender_origin || (result.city ? result.city.toUpperCase() : prev.sender_origin),
            }));
            setPincodeSuccess(result.message || `Verified: ${result.city}, ${result.state}`);
            setPincodeError('');
            setFieldErrors(prev => {
              const next = { ...prev };
              delete next['sender_pincode'];
              if (result.city) delete next['sender_city'];
              if (result.state) delete next['sender_state'];
              return next;
            });
          } else {
            setPincodeError(result.message || 'Invalid or unrecognized Indian PIN code.');
            setPincodeSuccess('');
          }
        })
        .catch(() => {
          if (active) {
            setPincodeError('Could not verify PIN code online.');
          }
        })
        .finally(() => {
          if (active) setPincodeLoading(false);
        });

      return () => {
        active = false;
      };
    } else {
      setPincodeLoading(false);
      setPincodeSuccess('');
      if (pin.length > 0 && pin.length < 6) {
        setPincodeError('PIN code must be 6 digits');
      } else {
        setPincodeError('');
      }
    }
  }, [formData.sender_pincode]);

  // Global Postal Code auto-lookup for Receiver
  useEffect(() => {
    const pin = (formData.receiver_pincode || '').trim();
    if (pin.length < 3) {
      setReceiverPincodeLoading(false);
      setReceiverPincodeSuccess('');
      setReceiverPincodeError('');
      return;
    }

    let active = true;
    const timeout = setTimeout(() => {
      setReceiverPincodeLoading(true);
      setReceiverPincodeError('');
      setReceiverPincodeSuccess('');

      lookupGlobalPincode(pin, formData.receiver_country)
        .then(result => {
          if (!active) return;
          if (result.valid && (result.city || result.state)) {
            setFormData(prev => ({
              ...prev,
              receiver_city: prev.receiver_city || result.city || '',
              receiver_state: prev.receiver_state || result.state || '',
              receiver_destination: prev.receiver_destination || (result.city ? result.city.toUpperCase() : prev.receiver_destination),
            }));
            const city = result.city || '';
            const country = formData.receiver_country || result.country || '';
            setReceiverPincodeSuccess(`Matched: ${city}${city && country ? ', ' : ''}${country}`);
            setReceiverPincodeError('');
            setFieldErrors(prev => {
              const next = { ...prev };
              delete next['receiver_pincode'];
              if (result.city) delete next['receiver_city'];
              if (result.state) delete next['receiver_state'];
              return next;
            });
          } else {
            setReceiverPincodeSuccess('');
            setReceiverPincodeError('');
          }
        })
        .catch(() => {
          if (active) setReceiverPincodeLoading(false);
        })
        .finally(() => {
          if (active) setReceiverPincodeLoading(false);
        });
    }, 700);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [formData.receiver_pincode, formData.receiver_country]);

  // Reset postal messages when destination country changes
  useEffect(() => {
    setReceiverPincodeSuccess('');
    setReceiverPincodeError('');
  }, [formData.receiver_country]);

  // Country Change Handler with Dial Code Sync
  const handleCountryChange = (newCountry: string) => {
    const oldDial = COUNTRY_DIAL_CODES[formData.receiver_country] || '';
    const newDial = COUNTRY_DIAL_CODES[newCountry] || '';
    let updatedPhone = formData.receiver_phone;
    if (oldDial && updatedPhone.startsWith(oldDial)) {
      const localPart = updatedPhone.slice(oldDial.length).trim();
      updatedPhone = newDial ? `${newDial} ${localPart}` : localPart;
    }
    setFormData(prev => ({
      ...prev,
      receiver_country: newCountry,
      receiver_phone: updatedPhone,
    }));
    if (fieldErrors['receiver_country']) {
      setFieldErrors(prev => {
        const next = { ...prev };
        delete next['receiver_country'];
        return next;
      });
    }
  };

  // Calculate Rates from API
  const calculateRates = useCallback(async (silent = false) => {
    const weightNum = Number(formData.actual_weight);
    if (!formData.receiver_country || !weightNum || weightNum <= 0) {
      if (!silent) {
        setValidationError('Please enter a destination country and actual weight (> 0) to calculate rates.');
      }
      return;
    }

    if (weightNum > 30) {
      if (!silent) {
        setValidationError('Maximum standard parcel booking weight is 30 kg. For heavier cargo, book via Enterprise Desk.');
      }
      return;
    }

    setCalculating(true);
    try {
      const boxesPayload = piecesList.length > 0 ? piecesList.map(p => ({
        actual_weight: Number(p.actualWeight) || 0,
        length: p.length ? Number(p.length) : undefined,
        width: p.width ? Number(p.width) : undefined,
        height: p.height ? Number(p.height) : undefined,
      })) : undefined;

      const res = await pricingApi.calculate({
        destination_country: formData.receiver_country,
        destination_postal_code: formData.receiver_pincode?.trim() || undefined,
        actual_weight: weightNum,
        length: formData.length ? Number(formData.length) : undefined,
        width: formData.width ? Number(formData.width) : undefined,
        height: formData.height ? Number(formData.height) : undefined,
        category: formData.category,
        boxes: boxesPayload,
      });
      setOptions(res.options || []);
      setServiceTiers(res.service_tiers || []);
      if (res.options && res.options.length > 0) {
        setSelectedOption(prev => {
          if (prev) {
            const match = res.options.find(
              o => o.courier_name === prev.courier_name && o.service_name === prev.service_name
            );
            if (match) return match;
          }
          return res.options[0];
        });
        if (fieldErrors['selectedOption']) {
          setFieldErrors(prev => {
            const next = { ...prev };
            delete next['selectedOption'];
            return next;
          });
        }
      } else {
        setSelectedOption(null);
      }
    } catch (err: any) {
      if (!silent) {
        setValidationError('Failed to calculate rates: ' + (err.message || 'Unknown network error'));
      }
    } finally {
      setCalculating(false);
    }
  }, [formData.receiver_country, formData.receiver_pincode, formData.actual_weight, formData.length, formData.width, formData.height, formData.category, piecesList, fieldErrors]);

  // Auto-calculate rates debounced
  useEffect(() => {
    const timer = setTimeout(() => {
      if (formData.receiver_country && Number(formData.actual_weight) > 0) {
        calculateRates(true);
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [formData.receiver_country, formData.receiver_pincode, formData.actual_weight, formData.length, formData.width, formData.height, formData.category, calculateRates]);

  // Main package Volumetric Weight Calculation (Single package or multi-box sum)
  const mainVolumetricWeight = useMemo(() => {
    if (piecesList.length > 0) {
      const sumVol = piecesList.reduce((acc, p) => acc + (Number(p.volumetricWeight) || 0), 0);
      return Number(sumVol.toFixed(2));
    }
    const l = Number(formData.length) || 0;
    const w = Number(formData.width) || 0;
    const h = Number(formData.height) || 0;
    const p = Number(formData.pieces) || 1;
    if (l > 0 && w > 0 && h > 0) {
      return Number(((l * w * h * p) / 5000).toFixed(2));
    }
    return 0;
  }, [formData.length, formData.width, formData.height, formData.pieces, piecesList]);

  // Main package Chargeable Weight Calculation
  const mainChargeWeight = useMemo(() => {
    const act = Number(formData.actual_weight) || 0;
    return Number(Math.max(act, mainVolumetricWeight).toFixed(2));
  }, [formData.actual_weight, mainVolumetricWeight]);

  // Piece Auto Calculation on Typing
  const handlePieceDimensionChange = (key: keyof PieceItem, value: string) => {
    const updated = { ...newPiece, [key]: value };
    const l = Number(updated.length) || 0;
    const w = Number(updated.width) || 0;
    const h = Number(updated.height) || 0;
    const p = Number(updated.pieces) || 1;
    const act = Number(updated.actualWeight) || 0;

    const vol = (l > 0 && w > 0 && h > 0) ? Number(((l * w * h * p) / 5000).toFixed(2)) : 0;
    const chg = Number(Math.max(act, vol).toFixed(2));

    updated.volumetricWeight = vol.toString();
    updated.chargeWeight = chg.toString();
    setNewPiece(updated);
  };

  // Add Piece & Auto Sync Totals to Form
  const handleAddPiece = () => {
    const act = Number(newPiece.actualWeight);
    if (!act || act <= 0) {
      alert('Please enter a valid actual weight for this piece.');
      return;
    }
    const updated = [...piecesList, newPiece];
    setPiecesList(updated);

    // Auto sync sum of pieces and actual weight to main form
    const totalPcs = updated.reduce((acc, p) => acc + (Number(p.pieces) || 1), 0);
    const totalAct = updated.reduce((acc, p) => acc + (Number(p.actualWeight) || 0), 0);
    setFormData(prev => ({
      ...prev,
      pieces: totalPcs.toString(),
      actual_weight: totalAct.toFixed(2),
    }));

    setNewPiece({
      childAwb: '',
      actualWeight: '',
      pieces: '1',
      length: '',
      width: '',
      height: '',
      volumetricWeight: '0',
      chargeWeight: '0'
    });
  };

  // Remove Piece & Auto Sync Totals
  const handleRemovePiece = (idx: number) => {
    const updated = piecesList.filter((_, i) => i !== idx);
    setPiecesList(updated);
    if (updated.length > 0) {
      const totalPcs = updated.reduce((acc, p) => acc + (Number(p.pieces) || 1), 0);
      const totalAct = updated.reduce((acc, p) => acc + (Number(p.actualWeight) || 0), 0);
      setFormData(prev => ({
        ...prev,
        pieces: totalPcs.toString(),
        actual_weight: totalAct.toFixed(2),
      }));
    }
  };

  // Apply Pieces Table Totals to Main Form
  const handleApplyPiecesTotal = () => {
    if (piecesList.length === 0) return;
    const totalPcs = piecesList.reduce((acc, p) => acc + (Number(p.pieces) || 1), 0);
    const totalAct = piecesList.reduce((acc, p) => acc + (Number(p.actualWeight) || 0), 0);
    setFormData(prev => ({
      ...prev,
      pieces: totalPcs.toString(),
      actual_weight: totalAct.toFixed(2),
    }));
  };

  // Performa Item Calculation
  const handlePerformaChange = (key: keyof PerformaItem, value: string) => {
    const updated = { ...newPerforma, [key]: value };
    const qty = Number(updated.quantity) || 0;
    const rate = Number(updated.rate) || 0;
    const igstPct = Number(updated.igstPercent) || 0;

    const amt = qty * rate;
    const igstAmt = (amt * igstPct) / 100;

    updated.amount = amt.toFixed(2);
    updated.igstAmount = igstAmt.toFixed(2);
    setNewPerforma(updated);
  };

  const handleAddPerforma = () => {
    if (!newPerforma.description.trim()) {
      alert('Please enter a description for the performa item.');
      return;
    }
    setPerformaList(prev => [...prev, newPerforma]);
    setNewPerforma({
      boxNo: (performaList.length + 2).toString(),
      package: 'Box',
      description: '',
      hsCode: '',
      quantity: '1',
      weight: '1',
      unit: 'PCS',
      rate: '0',
      amount: '0',
      igstPercent: '18',
      igstAmount: '0'
    });
  };

  const handleRemovePerforma = (idx: number) => {
    setPerformaList(prev => prev.filter((_, i) => i !== idx));
  };

  // Comprehensive Input Validation
  const validateAll = (): boolean => {
    const errors: Record<string, string> = {};

    // 1. Account Details
    const bookDateCheck = validateRequiredText(formData.book_date, 'Book Date', 1);
    if (!bookDateCheck.valid) errors.book_date = bookDateCheck.message!;

    const clientNameCheck = validateRequiredText(formData.client_name, 'Client Name', 2);
    if (!clientNameCheck.valid) errors.client_name = clientNameCheck.message!;

    // 2. Shipper Details
    const originCheck = validateRequiredText(formData.sender_origin, 'Origin City', 2);
    if (!originCheck.valid) errors.sender_origin = originCheck.message!;

    // Shipper company is optional (if provided, min 2 chars)
    if (formData.sender_company.trim()) {
      const shipperCompanyCheck = validateRequiredText(formData.sender_company, 'Company Name', 2);
      if (!shipperCompanyCheck.valid) errors.sender_company = shipperCompanyCheck.message!;
    }

    const senderNameCheck = validateFullName(formData.sender_name, 'Contact Name');
    if (!senderNameCheck.valid) errors.sender_name = senderNameCheck.message!;

    const senderAddressCheck = validateRequiredText(formData.sender_address, 'Pickup Address 1', 5);
    if (!senderAddressCheck.valid) errors.sender_address = senderAddressCheck.message!;

    const senderPinCheck = validatePincode(formData.sender_pincode, true);
    if (!senderPinCheck.valid) {
      errors.sender_pincode = senderPinCheck.message!;
    } else if (pincodeError) {
      errors.sender_pincode = pincodeError;
    }

    const senderCityCheck = validateIndianCity(formData.sender_city);
    if (!senderCityCheck.valid) errors.sender_city = senderCityCheck.message!;

    const senderStateCheck = validateIndianState(formData.sender_state);
    if (!senderStateCheck.valid) {
      errors.sender_state = senderStateCheck.message!;
    }

    const senderPhoneCheck = validateIndianPhone(formData.sender_phone);
    if (!senderPhoneCheck.valid) errors.sender_phone = senderPhoneCheck.message!;

    if (formData.sender_email.trim()) {
      const emailCheck = validateEmail(formData.sender_email);
      if (!emailCheck.valid) errors.sender_email = emailCheck.message!;
    }

    // 3. Consignee Details
    const destCheck = validateRequiredText(formData.receiver_destination, 'Destination', 2);
    if (!destCheck.valid) errors.receiver_destination = destCheck.message!;

    // Consignee company is optional (if provided, min 2 chars)
    if (formData.receiver_company.trim()) {
      const consigneeCompanyCheck = validateRequiredText(formData.receiver_company, 'Company Name', 2);
      if (!consigneeCompanyCheck.valid) errors.receiver_company = consigneeCompanyCheck.message!;
    }

    const receiverNameCheck = validateFullName(formData.receiver_name, 'Contact Name');
    if (!receiverNameCheck.valid) errors.receiver_name = receiverNameCheck.message!;

    const receiverAddressCheck = validateRequiredText(formData.receiver_address, 'Delivery Address 1', 5);
    if (!receiverAddressCheck.valid) errors.receiver_address = receiverAddressCheck.message!;

    const countryCheck = validateRequiredText(formData.receiver_country, 'Destination Country', 2);
    if (!countryCheck.valid) errors.receiver_country = countryCheck.message!;

    const receiverPinCheck = validatePincode(formData.receiver_pincode, false, formData.receiver_country);
    if (!receiverPinCheck.valid) errors.receiver_pincode = receiverPinCheck.message!;

    const receiverCityCheck = validateRequiredText(formData.receiver_city, 'City', 2);
    if (!receiverCityCheck.valid) errors.receiver_city = receiverCityCheck.message!;

    const receiverStateCheck = validateRequiredText(formData.receiver_state, 'State', 2);
    if (!receiverStateCheck.valid) errors.receiver_state = receiverStateCheck.message!;

    const receiverPhoneCheck = validatePhone(formData.receiver_phone, true, formData.receiver_country);
    if (!receiverPhoneCheck.valid) errors.receiver_phone = receiverPhoneCheck.message!;

    if (formData.receiver_email.trim()) {
      const emailCheck = validateEmail(formData.receiver_email);
      if (!emailCheck.valid) errors.receiver_email = emailCheck.message!;
    }

    // 4. Services & Rates
    const wtCheck = validatePositiveNumber(formData.actual_weight, 'Actual Weight', 0.05, 30);
    if (!wtCheck.valid) {
      errors.actual_weight = Number(formData.actual_weight) > 30
        ? 'Maximum parcel booking weight is 30 kg. For heavier cargo, book via Enterprise Desk.'
        : wtCheck.message!;
    }

    const pcsCheck = validatePositiveNumber(formData.pieces, 'Pieces', 1, 9999);
    if (!pcsCheck.valid) errors.pieces = pcsCheck.message!;

    if (!selectedOption) {
      errors.selectedOption = 'Please select a live courier rate from the Available Rates list.';
    }

    setFieldErrors(errors);
    const errorKeys = Object.keys(errors);
    if (errorKeys.length > 0) {
      const firstKey = errorKeys[0];
      setValidationError(`Please resolve ${errorKeys.length} issue(s) before saving. First error: ${errors[firstKey]}`);

      // Smooth scroll & focus to the first invalid field
      const element = document.getElementById(`field-${firstKey}`);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        element.focus?.();
      }
      return false;
    }

    setValidationError('');
    return true;
  };

  // Submit Handler
  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateAll()) return;
    if (!selectedOption) return;

    setLoading(true);
    try {
      // Determine canonical state if available
      const senderStateCheck = validateIndianState(formData.sender_state);
      const cleanSenderState = senderStateCheck.canonical || formData.sender_state;

      // Incorporate company name into sender name if provided and not already included
      let finalSenderName = formData.sender_name.trim();
      if (formData.sender_company.trim() && !finalSenderName.toLowerCase().includes(formData.sender_company.trim().toLowerCase())) {
        finalSenderName = `${formData.sender_company.trim()} (${finalSenderName})`;
      }

      // Incorporate consignee company into receiver name if provided and not already included
      let finalReceiverName = formData.receiver_name.trim();
      if (formData.receiver_company.trim() && !finalReceiverName.toLowerCase().includes(formData.receiver_company.trim().toLowerCase())) {
        finalReceiverName = `${formData.receiver_company.trim()} (Attn: ${finalReceiverName})`;
      }

      // Format customs performa item summary if items exist
      let fullItemDesc = formData.content?.trim() || `${formData.pieces} pcs ${formData.category}`;
      if (performaList.length > 0) {
        const performaSummary = performaList.map(p =>
          `${p.package}: ${p.description || 'Item'} (Qty: ${p.quantity}, Wt: ${p.weight}kg${p.hsCode ? `, HS: ${p.hsCode}` : ''})`
        ).join('; ');
        fullItemDesc = `${fullItemDesc} | Manifest: ${performaSummary}`;
      }

      // Calculate fallback declared value from performa list if shipment_value is blank
      let declaredVal = formData.shipment_value ? Number(formData.shipment_value) : undefined;
      if (!declaredVal && performaList.length > 0) {
        const sumPerformaVal = performaList.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
        if (sumPerformaVal > 0) declaredVal = sumPerformaVal;
      }

      // Multi-box payload
      const boxesPayload = piecesList.length > 0 ? piecesList.map(p => ({
        actual_weight: Number(p.actualWeight) || 0,
        length: p.length ? Number(p.length) : undefined,
        width: p.width ? Number(p.width) : undefined,
        height: p.height ? Number(p.height) : undefined,
      })) : undefined;

      const boxesDetailJson = piecesList.length > 0 ? JSON.stringify(piecesList) : undefined;

      const payload: ShipmentCreate = {
        customer_id: formData.customer_id,
        sender_name: finalSenderName,
        sender_phone: formData.sender_phone,
        sender_email: formData.sender_email || undefined,
        sender_address: formData.sender_address_2 ? `${formData.sender_address}, ${formData.sender_address_2}` : formData.sender_address,
        sender_city: formData.sender_city,
        sender_state: cleanSenderState,
        sender_pincode: formData.sender_pincode,
        receiver_name: finalReceiverName,
        receiver_phone: formData.receiver_phone,
        receiver_email: formData.receiver_email || undefined,
        receiver_address: formData.receiver_address_2 ? `${formData.receiver_address}, ${formData.receiver_address_2}` : formData.receiver_address,
        receiver_city: formData.receiver_city,
        receiver_state: formData.receiver_state,
        receiver_pincode: formData.receiver_pincode,
        receiver_country: formData.receiver_country,
        actual_weight: Number(formData.actual_weight),
        length: formData.length ? Number(formData.length) : undefined,
        width: formData.width ? Number(formData.width) : undefined,
        height: formData.height ? Number(formData.height) : undefined,
        category: formData.category,
        courier_name: selectedOption.courier_name,
        service_name: selectedOption.service_name,
        service_tier: selectedOption.service_tier || (selectedServiceTier !== 'ALL' ? selectedServiceTier : undefined),
        carrier_code: selectedOption.carrier_code || (selectedVendorCode !== 'AUTO' ? selectedVendorCode : undefined),
        total_price: selectedOption.total,
        estimated_days: selectedOption.estimated_days,
        payment_mode: formData.payment_type.toLowerCase().includes('cash') ? 'cash_on_pickup' : 'prepaid_online',
        item_description: fullItemDesc,
        declared_value: declaredVal,
        special_instructions: formData.instruction || undefined,
        boxes: boxesPayload,
        boxes_detail: boxesDetailJson,
      };

      const res = await shipmentsApi.create(payload);
      setBookingSuccess(res.booking_number);
    } catch (err: any) {
      setValidationError('Failed to create booking: ' + (err.message || 'Unknown server error'));
    } finally {
      setLoading(false);
    }
  };

  // Reset Form Handler
  const handleResetForm = () => {
    setBookingSuccess('');
    setPiecesList([]);
    setPerformaList([]);
    setFieldErrors({});
    setValidationError('');
    setSelectedOption(null);
    setOptions([]);
    setFormData({
      customer_id: undefined,
      book_date: new Date().toISOString().slice(0, 10),
      booking_time: new Date().toTimeString().slice(0, 5).replace(':', ''),
      client_name: 'Direct Walk-in / Retail',
      client_code: 'WALK-IN',
      credit_limit: '0',
      credit_used: '0',
      credit_balance: '0',

      sender_origin: '',
      sender_origin_code: '',
      sender_company: '',
      sender_name: '',
      sender_address: '',
      sender_address_2: '',
      sender_pincode: '',
      sender_city: '',
      sender_state: '',
      sender_telephone: '',
      sender_phone: '',
      sender_email: '',
      sender_country: 'INDIA',
      sender_iec_no: '',
      sender_document_type: 'PAN',
      sender_document_no: '',

      receiver_destination: '',
      receiver_destination_code: '',
      receiver_company: '',
      receiver_name: '',
      receiver_address: '',
      receiver_address_2: '',
      receiver_country: 'United States',
      receiver_pincode: '',
      receiver_city: '',
      receiver_state: '',
      receiver_telephone: '',
      receiver_phone: '',
      receiver_email: '',
      receiver_iec_no: '',
      receiver_document_type: 'PASSPORT',
      receiver_document_no: '',

      category: 'documents',
      shipment_value: '',
      shipment_currency: 'INR',
      pieces: '1',
      pieces_type: 'DOX',
      actual_weight: '1',
      length: '',
      width: '',
      height: '',
      commercial: false,
      oda: false,
      medical_charges: false,

      csb_type: 'CSB 4',
      invoice_date: new Date().toISOString().slice(0, 10),
      term_of_invoice: 'FOB',
      department_no: '',
      gst_invoice: false,
      invoice_no: '',
      export_reason: 'UNSOLICITED GIFT - NOT FOR SALE',
      format: 'STANDARD',

      contract_charges: '0.00',
      other_charges: '0.00',
      surcharge: '0.00',
      igst: '0.00',
      cgst: '0.00',
      sgst: '0.00',

      payment_type: 'CASH (SOA)',
      reference_no: '',
      content: 'Export documents and business correspondence',
      instruction: 'Handle with care. Deliver directly to consignee address.',
    });
    setPincodeSuccess('');
    setPincodeError('');
    setReceiverPincodeSuccess('');
    setReceiverPincodeError('');
  };

  const handleCopyBooking = () => {
    if (bookingSuccess) {
      navigator.clipboard.writeText(bookingSuccess);
      setCopiedBooking(true);
      setTimeout(() => setCopiedBooking(false), 2000);
    }
  };

  // Helper Input Styling Generator
  const inputClass = (hasError?: boolean, disabled?: boolean) =>
    cn(
      'w-full rounded-lg border bg-[var(--bg-card)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none transition-all shadow-xs',
      hasError
        ? 'border-rose-400 dark:border-rose-500 bg-rose-50/20 dark:bg-rose-500/10 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
        : 'border-[var(--border-default)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-primary)]/15',
      disabled && 'bg-[var(--bg-surface)] text-[var(--text-muted)] cursor-not-allowed border-dashed'
    );

  // Success Confirmation Screen (CRM Themed)
  if (bookingSuccess) {
    return (
      <div className="crm-smooth max-w-2xl mx-auto px-4 py-10">
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-card)] p-8 md:p-12 text-center shadow-lg">
          <div className="size-20 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-6 shadow-xs border border-emerald-200 dark:border-emerald-800/40">
            <CheckCircle2 size={44} strokeWidth={2.2} />
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Shipment Booked Successfully!
          </h1>
          <p className="mt-2 text-sm text-[var(--text-subtle)] max-w-md mx-auto">
            The Air Waybill has been registered and verified with carrier reservation.
          </p>

          <div className="mt-8 p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-left">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Booking Reference AWB
              </span>
              <div className="text-2xl font-mono font-bold text-[var(--brand-primary)]">
                {bookingSuccess}
              </div>
            </div>
            <Button
              variant="outline"
              
              onClick={handleCopyBooking}
              className="gap-1.5"
            >
              {copiedBooking ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              {copiedBooking ? 'Copied' : 'Copy AWB'}
            </Button>
          </div>

          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
            <div className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)]">
              <span className="block text-[11px] text-[var(--text-muted)]">Sender</span>
              <span className="text-xs font-semibold text-[var(--text-primary)] truncate block">{formData.sender_name || 'UCL Client'}</span>
            </div>
            <div className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)]">
              <span className="block text-[11px] text-[var(--text-muted)]">Destination</span>
              <span className="text-xs font-semibold text-[var(--text-primary)] truncate block">{formData.receiver_country}</span>
            </div>
            <div className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)]">
              <span className="block text-[11px] text-[var(--text-muted)]">Weight</span>
              <span className="text-xs font-semibold text-[var(--text-primary)] block">{formData.actual_weight} Kgs</span>
            </div>
            <div className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)]">
              <span className="block text-[11px] text-[var(--text-muted)]">Total Tariff</span>
              <span className="text-xs font-semibold text-emerald-600 block">₹{selectedOption?.total || '0'}</span>
            </div>
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 col-span-2 sm:col-span-4 flex items-center justify-between">
              <div>
                <span className="block text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">Assigned Courier Service &amp; 3PL Vendor</span>
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {selectedOption?.service_tier_title || selectedOption?.service_name || 'Express Priority'} via <strong>{selectedOption?.courier_name}</strong>
                  {selectedOption?.carrier_code && <span className="ml-1 text-[10px] text-slate-500 font-mono">[{selectedOption.carrier_code}]</span>}
                </span>
              </div>
              <div className="text-right">
                <span className="block text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">Estimated Transit</span>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">{selectedOption?.estimated_days || '3-5'} Business Days</span>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <Button
              variant="primary"
              onClick={handleResetForm}
              className="gap-2"
            >
              <PlusCircle size={16} /> Create Another Booking
            </Button>
            <Button
              variant="outline"
              onClick={() => router.push('/shipments')}
              className="gap-2"
            >
              <Package size={16} /> View in Shipments
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="crm-smooth flex flex-col gap-6 pb-16">
      {/* ── Page Header (CRM Intro Pattern) ────────────────────────── */}
      <PageIntro
        icon={Package}
        title="New Booking"
        description="Air Waybill consignment entry, tariff calculator, and carrier manifest booking."
        stat="Desk AWB"
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              
              onClick={handleResetForm}
              className="gap-1.5"
            >
              <RefreshCw size={13} /> Reset Form
            </Button>
            <Button
              variant="outline"
              
              onClick={() => calculateRates(false)}
              disabled={calculating}
              className="gap-1.5"
            >
              <Zap size={13} className={calculating ? 'animate-spin text-amber-500' : 'text-amber-500'} />
              {calculating ? 'Calculating...' : 'Recalculate Rates'}
            </Button>
            <Button
              variant="primary"
              
              onClick={handleBookingSubmit}
              disabled={loading}
              className="gap-1.5"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
              {loading ? 'Saving...' : 'Save Booking'}
            </Button>
          </div>
        }
      />

      {/* ── CRM Account Status & Credit Limit Strip ──────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-primary)] text-white shadow-xs">
            <User size={15} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Account: {formData.client_name}
              </span>
              <span className="text-[11px] font-mono text-[var(--text-muted)] bg-[var(--bg-surface)] px-1.5 py-0.5 rounded border border-[var(--border-default)]">
                Code: {formData.client_code}
              </span>
            </div>
            <span className="text-[11px] text-[var(--text-subtle)]">
              Authorized Staff Desk · Desk User: {formData.client_code}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Tag tone={TONES.brand}>
            <span>Limit: ₹{Number(formData.credit_limit).toLocaleString('en-IN')}</span>
          </Tag>
          <Tag tone={TONES.amber}>
            <span>Used: ₹{Number(formData.credit_used).toLocaleString('en-IN')}</span>
          </Tag>
          <Tag tone={TONES.rose}>
            <span>Balance: ₹{Number(formData.credit_balance).toLocaleString('en-IN')}</span>
          </Tag>
          {selectedOption && (
            <Tag tone={TONES.teal} className="font-semibold">
              Selected: {selectedOption.courier_name} (₹{selectedOption.total})
            </Tag>
          )}
        </div>
      </div>

      {/* ── Top Validation Error Banner ─────────────────────────────── */}
      {validationError && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 text-rose-800 dark:text-rose-200 shadow-xs flex items-start gap-3 animate-in fade-in duration-200">
          <AlertCircle size={18} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-semibold">{validationError}</p>
            <p className="mt-0.5 text-rose-700/80 dark:text-rose-300/80">
              Please inspect the highlighted fields below with red borders and fix the errors.
            </p>
          </div>
        </div>
      )}

      {/* ── 1. Account Details Panel ────────────────────────────────── */}
      <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-xs overflow-hidden">
        <header className={cn('px-4 py-3 border-b flex items-center justify-between', TONES.brand.tint, TONES.brand.tintBorder)}>
          <div className="flex items-center gap-2.5">
            <IconChip icon={FileText} tone="brand" size="md" />
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Account Details</h2>
              <p className="text-[11px] text-[var(--text-subtle)]">Booking schedule, client association, and desk ledger identity</p>
            </div>
          </div>
          <span className="text-[11px] font-medium text-[var(--brand-hover)] dark:text-emerald-400 bg-white/70 dark:bg-black/20 px-2 py-0.5 rounded-md border border-[var(--border-default)]">
            Primary Register
          </span>
        </header>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {/* Book Date */}
          <div className="min-w-0">
            <label htmlFor="field-book_date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Book Date <span className="text-rose-500 font-bold">*</span>
            </label>
            <input
              id="field-book_date"
              type="date"
              value={formData.book_date}
              onChange={e => updateField('book_date', e.target.value)}
              className={inputClass(!!fieldErrors.book_date)}
            />
            {fieldErrors.book_date && (
              <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                <AlertCircle size={12} /> {fieldErrors.book_date}
              </p>
            )}
          </div>

          {/* Booking Time */}
          <div className="min-w-0">
            <label htmlFor="field-booking_time" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Booking Time (HHMM)
            </label>
            <input
              id="field-booking_time"
              type="text"
              value={formData.booking_time}
              onChange={e => updateField('booking_time', e.target.value)}
              placeholder="e.g. 2234"
              className={inputClass()}
            />
          </div>

          {/* Customer / Account Select */}
          <div className="min-w-0">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5 flex items-center justify-between">
              <span>Account Type</span>
              {formData.customer_id && (
                <span className="text-[10px] text-emerald-600 font-semibold">CUST #{formData.customer_id}</span>
              )}
            </label>
            <select
              value={formData.customer_id ? String(formData.customer_id) : 'walk-in'}
              onChange={e => {
                const val = e.target.value;
                if (val === 'walk-in') {
                  setFormData(p => ({
                    ...p,
                    customer_id: undefined,
                    client_name: 'Direct Walk-in / Retail',
                    client_code: 'WALK-IN',
                    credit_limit: '0',
                    credit_used: '0',
                    credit_balance: '0',
                  }));
                } else {
                  const cust = registeredCustomers.find(u => String(u.id) === val);
                  if (cust) {
                    setFormData(p => ({
                      ...p,
                      customer_id: cust.id,
                      client_name: cust.full_name || cust.email,
                      client_code: `CUST-${cust.id}`,
                      credit_limit: '50000',
                      credit_used: '0',
                      credit_balance: '50000',
                      sender_name: p.sender_name || cust.full_name || '',
                      sender_phone: p.sender_phone || cust.phone || '',
                      sender_email: p.sender_email || cust.email || '',
                    }));
                  }
                }
              }}
              className={inputClass()}
            >
              <option value="walk-in">Direct Walk-in / Retail</option>
              {registeredCustomers.map(u => (
                <option key={u.id} value={String(u.id)}>
                  {u.full_name || u.email} ({u.phone || u.email})
                </option>
              ))}
            </select>
          </div>

          {/* Client Name */}
          <div className="min-w-0">
            <label htmlFor="field-client_name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Client Name <span className="text-rose-500 font-bold">*</span>
            </label>
            <input
              id="field-client_name"
              type="text"
              value={formData.client_name}
              onChange={e => updateField('client_name', e.target.value)}
              placeholder="Client / Company identity"
              className={inputClass(!!fieldErrors.client_name)}
            />
            {fieldErrors.client_name && (
              <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                <AlertCircle size={12} /> {fieldErrors.client_name}
              </p>
            )}
          </div>

          {/* Client Code */}
          <div className="min-w-0">
            <label htmlFor="field-client_code" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Client Code
            </label>
            <input
              id="field-client_code"
              type="text"
              value={formData.client_code}
              readOnly
              className={inputClass(false, true)}
            />
          </div>
        </div>
      </section>

      {/* ── 2. Three-Column Main Consignment Grid ────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* ── COLUMN 1: Shipper Details ──────────────────────────────── */}
        <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-xs overflow-hidden flex flex-col">
          <header className={cn('px-4 py-3 border-b flex items-center justify-between', TONES.indigo.tint, TONES.indigo.tintBorder)}>
            <div className="flex items-center gap-2.5">
              <IconChip icon={MapPin} tone="indigo" size="md" />
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Shipper Details</h2>
                <p className="text-[11px] text-[var(--text-subtle)]">Sender contact, pickup point & origin</p>
              </div>
            </div>
            <Tag tone={TONES.indigo}>Origin</Tag>
          </header>

          <div className="p-4 space-y-3.5 flex-1">
            {/* Origin & Port Code */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-sender_origin" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Origin City <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-sender_origin"
                  type="text"
                  value={formData.sender_origin}
                  onChange={e => updateField('sender_origin', e.target.value)}
                  placeholder="e.g. MUMBAI"
                  className={inputClass(!!fieldErrors.sender_origin)}
                />
                {fieldErrors.sender_origin && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.sender_origin}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="field-sender_origin_code" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Port Code
                </label>
                <input
                  id="field-sender_origin_code"
                  type="text"
                  value={formData.sender_origin_code}
                  onChange={e => updateField('sender_origin_code', e.target.value)}
                  placeholder="e.g. BOM"
                  className={inputClass()}
                />
              </div>
            </div>

            {/* Shipper Company Name */}
            <div>
              <label htmlFor="field-sender_company" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Shipper Company Name <span className="text-[11px] font-normal text-[var(--text-subtle)]">(Optional for individuals)</span>
              </label>
              <input
                id="field-sender_company"
                type="text"
                value={formData.sender_company}
                onChange={e => updateField('sender_company', e.target.value)}
                placeholder="Company / Business (Optional)"
                className={inputClass(!!fieldErrors.sender_company)}
              />
              {fieldErrors.sender_company && (
                <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                  <AlertCircle size={12} /> {fieldErrors.sender_company}
                </p>
              )}
            </div>

            {/* Contact Person & Address 1 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-sender_name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Contact Person <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-sender_name"
                  type="text"
                  value={formData.sender_name}
                  onChange={e => updateField('sender_name', e.target.value)}
                  placeholder="Full contact name"
                  className={inputClass(!!fieldErrors.sender_name)}
                />
                {fieldErrors.sender_name && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.sender_name}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="field-sender_address" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Address Line 1 <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-sender_address"
                  type="text"
                  value={formData.sender_address}
                  onChange={e => updateField('sender_address', e.target.value)}
                  placeholder="Street / Building No."
                  className={inputClass(!!fieldErrors.sender_address)}
                />
                {fieldErrors.sender_address && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.sender_address}
                  </p>
                )}
              </div>
            </div>

            {/* Address Line 2 */}
            <div>
              <label htmlFor="field-sender_address_2" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Address Line 2 (Optional)
              </label>
              <input
                id="field-sender_address_2"
                type="text"
                value={formData.sender_address_2}
                onChange={e => updateField('sender_address_2', e.target.value)}
                placeholder="Suite, Landmark, Area"
                className={inputClass()}
              />
            </div>

            {/* Pincode & City */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-sender_pincode" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  PIN Code <span className="text-rose-500 font-bold">*</span>
                  {pincodeLoading && <span className="ml-1 text-[10px] text-blue-500 font-normal">Checking...</span>}
                </label>
                <input
                  id="field-sender_pincode"
                  type="text"
                  value={formData.sender_pincode}
                  onChange={e => updateField('sender_pincode', e.target.value)}
                  placeholder="6-digit PIN"
                  maxLength={6}
                  className={inputClass(!!fieldErrors.sender_pincode || !!pincodeError)}
                />
                {pincodeSuccess && (
                  <p className="mt-1 text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                    <Check size={12} /> {pincodeSuccess}
                  </p>
                )}
                {(fieldErrors.sender_pincode || pincodeError) && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.sender_pincode || pincodeError}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="field-sender_city" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  City <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-sender_city"
                  type="text"
                  value={formData.sender_city}
                  onChange={e => updateField('sender_city', e.target.value)}
                  placeholder="City"
                  className={inputClass(!!fieldErrors.sender_city)}
                />
                {fieldErrors.sender_city && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.sender_city}
                  </p>
                )}
              </div>
            </div>

            {/* State & Telephone */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-sender_state" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  State <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-sender_state"
                  type="text"
                  value={formData.sender_state}
                  onChange={e => updateField('sender_state', e.target.value)}
                  placeholder="e.g. Maharashtra"
                  className={inputClass(!!fieldErrors.sender_state)}
                />
                {fieldErrors.sender_state && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.sender_state}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="field-sender_telephone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Telephone (Landline)
                </label>
                <input
                  id="field-sender_telephone"
                  type="text"
                  value={formData.sender_telephone}
                  onChange={e => updateField('sender_telephone', e.target.value)}
                  placeholder="Office landline"
                  className={inputClass()}
                />
              </div>
            </div>

            {/* Mobile No & Email */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-sender_phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Mobile No. <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-sender_phone"
                  type="text"
                  value={formData.sender_phone}
                  onChange={e => updateField('sender_phone', e.target.value)}
                  placeholder="10-digit mobile"
                  className={inputClass(!!fieldErrors.sender_phone)}
                />
                {fieldErrors.sender_phone && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.sender_phone}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="field-sender_email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  E-Mail
                </label>
                <input
                  id="field-sender_email"
                  type="email"
                  value={formData.sender_email}
                  onChange={e => updateField('sender_email', e.target.value)}
                  placeholder="client@company.com"
                  className={inputClass(!!fieldErrors.sender_email)}
                />
                {fieldErrors.sender_email && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.sender_email}
                  </p>
                )}
              </div>
            </div>

            {/* Country & IEC No */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Country
                </label>
                <input
                  type="text"
                  value="INDIA"
                  readOnly
                  className={inputClass(false, true)}
                />
              </div>
              <div>
                <label htmlFor="field-sender_iec_no" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  IEC No.
                </label>
                <input
                  id="field-sender_iec_no"
                  type="text"
                  value={formData.sender_iec_no}
                  onChange={e => updateField('sender_iec_no', e.target.value)}
                  placeholder="10-digit IEC"
                  className={inputClass()}
                />
              </div>
            </div>

            {/* Document Type & Document No */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-sender_document_type" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  KYC Doc Type
                </label>
                <select
                  id="field-sender_document_type"
                  value={formData.sender_document_type}
                  onChange={e => updateField('sender_document_type', e.target.value)}
                  className={inputClass()}
                >
                  <option value="PAN">PAN Card</option>
                  <option value="GSTIN">GSTIN Certificate</option>
                  <option value="AADHAAR">Aadhaar Card</option>
                  <option value="PASSPORT">Passport</option>
                </select>
              </div>
              <div>
                <label htmlFor="field-sender_document_no" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Document No.
                </label>
                <input
                  id="field-sender_document_no"
                  type="text"
                  value={formData.sender_document_no}
                  onChange={e => updateField('sender_document_no', e.target.value)}
                  placeholder="Doc identification #"
                  className={inputClass()}
                />
              </div>
            </div>
          </div>
        </section>

        {/* ── COLUMN 2: Consignee Details ────────────────────────────── */}
        <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-xs overflow-hidden flex flex-col">
          <header className={cn('px-4 py-3 border-b flex items-center justify-between', TONES.sky.tint, TONES.sky.tintBorder)}>
            <div className="flex items-center gap-2.5">
              <IconChip icon={Globe} tone="sky" size="md" />
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Consignee Details</h2>
                <p className="text-[11px] text-[var(--text-subtle)]">Recipient address & international destination</p>
              </div>
            </div>
            <Tag tone={TONES.sky}>Destination</Tag>
          </header>

          <div className="p-4 space-y-3.5 flex-1">
            {/* Destination & Port Code */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-receiver_destination" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Destination City <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-receiver_destination"
                  type="text"
                  value={formData.receiver_destination}
                  onChange={e => updateField('receiver_destination', e.target.value)}
                  placeholder="e.g. NEW YORK"
                  className={inputClass(!!fieldErrors.receiver_destination)}
                />
                {fieldErrors.receiver_destination && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.receiver_destination}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="field-receiver_destination_code" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Port Code
                </label>
                <input
                  id="field-receiver_destination_code"
                  type="text"
                  value={formData.receiver_destination_code}
                  onChange={e => updateField('receiver_destination_code', e.target.value)}
                  placeholder="e.g. JFK"
                  className={inputClass()}
                />
              </div>
            </div>

            {/* Consignee Company Name */}
            <div>
              <label htmlFor="field-receiver_company" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Consignee Company Name <span className="text-[11px] font-normal text-[var(--text-subtle)]">(Optional for individuals)</span>
              </label>
              <input
                id="field-receiver_company"
                type="text"
                value={formData.receiver_company}
                onChange={e => updateField('receiver_company', e.target.value)}
                placeholder="Company / Recipient Entity (Optional)"
                className={inputClass(!!fieldErrors.receiver_company)}
              />
              {fieldErrors.receiver_company && (
                <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                  <AlertCircle size={12} /> {fieldErrors.receiver_company}
                </p>
              )}
            </div>

            {/* Contact Person & Address Line 1 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-receiver_name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Contact Person <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-receiver_name"
                  type="text"
                  value={formData.receiver_name}
                  onChange={e => updateField('receiver_name', e.target.value)}
                  placeholder="Recipient Contact Name"
                  className={inputClass(!!fieldErrors.receiver_name)}
                />
                {fieldErrors.receiver_name && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.receiver_name}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="field-receiver_address" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Delivery Address 1 <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-receiver_address"
                  type="text"
                  value={formData.receiver_address}
                  onChange={e => updateField('receiver_address', e.target.value)}
                  placeholder="Street / Unit No."
                  className={inputClass(!!fieldErrors.receiver_address)}
                />
                {fieldErrors.receiver_address && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.receiver_address}
                  </p>
                )}
              </div>
            </div>

            {/* Address Line 2 */}
            <div>
              <label htmlFor="field-receiver_address_2" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Address Line 2 (Optional)
              </label>
              <input
                id="field-receiver_address_2"
                type="text"
                value={formData.receiver_address_2}
                onChange={e => updateField('receiver_address_2', e.target.value)}
                placeholder="Suite, Apt, Building"
                className={inputClass()}
              />
            </div>

            {/* Destination Country Select */}
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Destination Country <span className="text-rose-500 font-bold">*</span>
              </label>
              <SearchableCountrySelect
                value={formData.receiver_country}
                onChange={handleCountryChange}
                showPopularShortcuts={false}
                error={fieldErrors.receiver_country}
              />
            </div>

            {/* Postal Code & City */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-receiver_pincode" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Postal / ZIP Code <span className="text-rose-500 font-bold">*</span>
                  {receiverPincodeLoading && <span className="ml-1 text-[10px] text-blue-500">Searching...</span>}
                </label>
                <input
                  id="field-receiver_pincode"
                  type="text"
                  value={formData.receiver_pincode}
                  onChange={e => updateField('receiver_pincode', e.target.value)}
                  placeholder="Postal Code"
                  className={inputClass(!!fieldErrors.receiver_pincode || !!receiverPincodeError)}
                />
                {receiverPincodeSuccess && (
                  <p className="mt-1 text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                    <Check size={12} /> {receiverPincodeSuccess}
                  </p>
                )}
                {(fieldErrors.receiver_pincode || receiverPincodeError) && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.receiver_pincode || receiverPincodeError}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="field-receiver_city" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  City <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-receiver_city"
                  type="text"
                  value={formData.receiver_city}
                  onChange={e => updateField('receiver_city', e.target.value)}
                  placeholder="City"
                  className={inputClass(!!fieldErrors.receiver_city)}
                />
                {fieldErrors.receiver_city && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.receiver_city}
                  </p>
                )}
              </div>
            </div>

            {/* State & Telephone */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-receiver_state" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  State / Province <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-receiver_state"
                  type="text"
                  value={formData.receiver_state}
                  onChange={e => updateField('receiver_state', e.target.value)}
                  placeholder="State / Region"
                  className={inputClass(!!fieldErrors.receiver_state)}
                />
                {fieldErrors.receiver_state && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.receiver_state}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="field-receiver_telephone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Telephone (Landline)
                </label>
                <input
                  id="field-receiver_telephone"
                  type="text"
                  value={formData.receiver_telephone}
                  onChange={e => updateField('receiver_telephone', e.target.value)}
                  placeholder="Local telephone"
                  className={inputClass()}
                />
              </div>
            </div>

            {/* Mobile No & Email */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-receiver_phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Mobile No. <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-receiver_phone"
                  type="text"
                  value={formData.receiver_phone}
                  onChange={e => updateField('receiver_phone', e.target.value)}
                  placeholder={getPhonePlaceholder(formData.receiver_country)}
                  className={inputClass(!!fieldErrors.receiver_phone)}
                />
                {fieldErrors.receiver_phone && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.receiver_phone}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="field-receiver_email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  E-Mail
                </label>
                <input
                  id="field-receiver_email"
                  type="email"
                  value={formData.receiver_email}
                  onChange={e => updateField('receiver_email', e.target.value)}
                  placeholder="consignee@domain.com"
                  className={inputClass(!!fieldErrors.receiver_email)}
                />
                {fieldErrors.receiver_email && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.receiver_email}
                  </p>
                )}
              </div>
            </div>

            {/* IEC No & Document Type */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-receiver_document_type" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  ID Document Type
                </label>
                <select
                  id="field-receiver_document_type"
                  value={formData.receiver_document_type}
                  onChange={e => updateField('receiver_document_type', e.target.value)}
                  className={inputClass()}
                >
                  <option value="PASSPORT">Passport</option>
                  <option value="NATIONAL_ID">National ID / SSN</option>
                  <option value="TAX_ID">Federal Tax ID / VAT</option>
                  <option value="DRIVING_LICENSE">Driving License</option>
                </select>
              </div>
              <div>
                <label htmlFor="field-receiver_document_no" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Document No.
                </label>
                <input
                  id="field-receiver_document_no"
                  type="text"
                  value={formData.receiver_document_no}
                  onChange={e => updateField('receiver_document_no', e.target.value)}
                  placeholder="Tax/Passport #"
                  className={inputClass()}
                />
              </div>
            </div>
          </div>
        </section>

        {/* ── COLUMN 3: Services & Rates Details ─────────────────────── */}
        <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-xs overflow-hidden flex flex-col">
          <header className={cn('px-4 py-3 border-b flex items-center justify-between', TONES.amber.tint, TONES.amber.tintBorder)}>
            <div className="flex items-center gap-2.5">
              <IconChip icon={Zap} tone="amber" size="md" />
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Services & Rates</h2>
                <p className="text-[11px] text-[var(--text-subtle)]">Commodity, carrier selection & billable weight</p>
              </div>
            </div>
            <Tag tone={TONES.amber}>Tariffs</Tag>
          </header>

          <div className="p-4 space-y-3.5 flex-1">
            {/* Cargo Product / Category */}
            <div>
              <label htmlFor="field-category" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Product Category <span className="text-rose-500 font-bold">*</span>
              </label>
              <select
                id="field-category"
                value={formData.category}
                onChange={e => updateField('category', e.target.value)}
                className={inputClass()}
              >
                {CARGO_CATEGORIES.map(cat => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Courier Service & 3PL Vendor Selection */}
            <div className="p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Truck size={14} className="text-[var(--brand-primary)]" />
                  Courier Service &amp; Vendor Selection <span className="text-rose-500 font-bold">*</span>
                </span>
                <button
                  type="button"
                  onClick={() => calculateRates(false)}
                  disabled={calculating}
                  className="text-[11px] font-medium text-[var(--brand-hover)] dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={11} className={calculating ? 'animate-spin' : ''} />
                  {calculating ? 'Fetching...' : 'Refresh Rates'}
                </button>
              </div>

              {/* Courier Service Tier Selector */}
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">
                  1. Filter by Service Level / Tier
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs">
                  {[
                    { key: 'ALL', label: 'All Services', icon: Globe },
                    { key: 'EXPRESS', label: 'Express Priority', icon: Zap },
                    { key: 'STANDARD', label: 'Standard Air', icon: Plane },
                    { key: 'ECONOMY', label: 'Economy Saver', icon: TagIcon },
                  ].map(t => {
                    const IconComp = t.icon;
                    const isActive = selectedServiceTier === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => {
                          setSelectedServiceTier(t.key);
                          const match = options.find(o => t.key === 'ALL' || (o.service_tier || '').toUpperCase() === t.key);
                          if (match) setSelectedOption(match);
                        }}
                        className={cn(
                          "px-2.5 py-2 rounded-lg border text-left text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5",
                          isActive
                            ? "border-[var(--brand-primary)] bg-[var(--brand-light)] text-[var(--brand-primary)] font-semibold shadow-2xs ring-1 ring-[var(--brand-primary)]/20"
                            : "border-[var(--border-default)] hover:border-slate-300 dark:hover:border-slate-600 bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                        )}
                      >
                        <IconComp size={13} className={isActive ? "text-[var(--brand-primary)]" : "text-slate-400"} />
                        <span className="truncate">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Vendor Choice Selector */}
              <div>
                <label htmlFor="field-vendor-choice" className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  2. 3PL Courier Vendor / Carrier Partner
                </label>
                <select
                  id="field-vendor-choice"
                  value={selectedVendorCode}
                  onChange={e => {
                    const code = e.target.value;
                    setSelectedVendorCode(code);
                    if (code === 'AUTO') {
                      const match = (filteredOptions.length > 0 ? filteredOptions : options)[0];
                      if (match) setSelectedOption(match);
                    } else {
                      const match = options.find(o => (o.carrier_code || o.courier_name || '').toUpperCase() === code.toUpperCase());
                      if (match) setSelectedOption(match);
                    }
                  }}
                  className={inputClass()}
                >
                  <option value="AUTO">Auto-Assign Least Cost Vendor (Recommended)</option>
                  {availableVendors.map(v => (
                    <option key={v.code} value={v.code}>
                      {v.name} ({v.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Available Service Tariff Cards */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    3. Available Courier Services &amp; Tariffs
                  </label>
                  {options.length > 0 && (
                    <span className="text-[10px] text-slate-500 font-medium">
                      {(filteredOptions.length === 0 ? options : filteredOptions).length} option(s) available
                    </span>
                  )}
                </div>

                {calculating ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {[1, 2].map(n => (
                      <div key={n} className="p-3.5 sm:p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] animate-pulse space-y-2.5">
                        <div className="flex items-center gap-2">
                          <div className="w-4 h-4 rounded-full bg-slate-200 dark:bg-slate-700" />
                          <div className="h-3.5 bg-slate-200 dark:bg-slate-700 rounded w-2/3" />
                        </div>
                        <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/3" />
                      </div>
                    ))}
                  </div>
                ) : options.length === 0 ? (
                  <div className="p-4 text-center rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)]">
                    <Truck size={20} className="mx-auto mb-1.5 text-slate-400 opacity-60" />
                    <p className="font-medium text-[var(--text-primary)]">No carrier rates calculated yet</p>
                    <p className="text-[11px] mt-0.5">Please ensure destination country and package weight (&gt; 0) are filled above.</p>
                    <button
                      type="button"
                      onClick={() => calculateRates(false)}
                      className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white text-[11px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <RefreshCw size={11} /> Calculate Rates Now
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                    {(filteredOptions.length === 0 ? options : filteredOptions).map((opt, i) => {
                      const isSelected = selectedOption
                        ? selectedOption.courier_name === opt.courier_name && selectedOption.service_name === opt.service_name
                        : i === 0;

                      const displayName = opt.service_tier_title || opt.service_name || opt.courier_name;

                      const badge = opt.service_tier === 'EXPRESS' ? (
                        <span className="text-[9px] font-bold text-amber-800 dark:text-amber-200 bg-amber-100/90 dark:bg-amber-950/50 border border-amber-300/40 px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shrink-0">
                          <Zap size={9} /> Fastest SLA
                        </span>
                      ) : opt.service_tier === 'STANDARD' ? (
                        <span className="text-[9px] font-bold text-emerald-800 dark:text-emerald-200 bg-emerald-100/90 dark:bg-emerald-950/50 border border-emerald-300/40 px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shrink-0">
                          <Sparkles size={9} /> Recommended
                        </span>
                      ) : opt.service_tier === 'ECONOMY' ? (
                        <span className="text-[9px] font-bold text-blue-800 dark:text-blue-200 bg-blue-100/90 dark:bg-blue-950/50 border border-blue-300/40 px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shrink-0">
                          <TagIcon size={9} /> Best Value
                        </span>
                      ) : null;

                      return (
                        <div
                          key={`${opt.courier_name}-${opt.service_name}-${i}`}
                          onClick={() => {
                            setSelectedOption(opt);
                            if (opt.service_tier) setSelectedServiceTier(opt.service_tier.toUpperCase());
                            if (opt.carrier_code) setSelectedVendorCode(opt.carrier_code.toUpperCase());
                            if (fieldErrors.selectedOption) {
                              setFieldErrors(prev => {
                                const next = { ...prev };
                                delete next.selectedOption;
                                return next;
                              });
                            }
                          }}
                          className={cn(
                            "p-3.5 rounded-xl border-2 cursor-pointer transition-all flex flex-col justify-between gap-2.5",
                            isSelected
                              ? "border-[var(--brand-primary)] bg-[var(--brand-light)]/40 dark:bg-emerald-950/20 shadow-xs ring-1 ring-[var(--brand-primary)]/20"
                              : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-slate-300 dark:hover:border-slate-600"
                          )}
                        >
                          {/* Top: Radio selection + Complete Title */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div
                                className={cn(
                                  "w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5",
                                  isSelected
                                    ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                                    : "border-slate-300 dark:border-slate-600"
                                )}
                              >
                                {isSelected && <Check size={9} strokeWidth={3} />}
                              </div>
                              <span className="font-bold text-xs text-[var(--text-primary)] leading-snug break-words">
                                {displayName}
                              </span>
                            </div>
                            {badge}
                          </div>

                          {/* Rate & SLA line */}
                          <div className="flex items-baseline justify-between gap-1.5 pt-0.5">
                            <span className="text-sm sm:text-base font-bold font-mono text-[var(--brand-primary)] dark:text-emerald-400 tracking-tight shrink-0">
                              ₹{(opt.total || 0).toLocaleString('en-IN')}
                            </span>
                            <span className="text-[10px] text-emerald-800 dark:text-emerald-300 font-semibold bg-emerald-100/90 dark:bg-emerald-900/40 px-2 py-0.5 rounded shrink-0">
                              {opt.estimated_days ? opt.estimated_days.replace(' Business Days', ' Days').replace(' Business', '') : 'Standard'}
                            </span>
                          </div>

                          {/* Carrier & Cost breakdown footer */}
                          <div className="flex items-center justify-between text-[10px] text-[var(--text-secondary)] border-t border-[var(--border-default)] pt-1.5">
                            <span className="font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              via <strong>{opt.courier_name}</strong>
                            </span>
                            <span className="text-slate-400 dark:text-slate-500">
                              Base: ₹{opt.base_rate} · Fuel: ₹{opt.fuel_surcharge}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Hidden select preserving form automation / accessibility sync */}
                <select
                  id="field-selectedOption"
                  value={selectedOption ? `${selectedOption.courier_name}|${selectedOption.service_name}` : ''}
                  onChange={e => {
                    const [c, s] = e.target.value.split('|');
                    const opt = options.find(o => o.courier_name === c && o.service_name === s);
                    if (opt) {
                      setSelectedOption(opt);
                      if (opt.service_tier) setSelectedServiceTier(opt.service_tier.toUpperCase());
                      if (opt.carrier_code) setSelectedVendorCode(opt.carrier_code.toUpperCase());
                    }
                  }}
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                >
                  <option value="">None</option>
                  {options.map((opt, i) => (
                    <option key={i} value={`${opt.courier_name}|${opt.service_name}`}>
                      {opt.service_tier_title || opt.service_name}
                    </option>
                  ))}
                </select>

                {fieldErrors.selectedOption && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.selectedOption}
                  </p>
                )}
              </div>
            </div>

            {/* Estimated Delivery Time */}
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Estimated Delivery Time
              </label>
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-semibold text-emerald-700 dark:text-emerald-400">
                <Truck size={14} />
                <span>
                  {selectedOption ? `${selectedOption.estimated_days} (Business Days)` : 'Awaiting rate calculation...'}
                </span>
              </div>
            </div>

            {/* Shipment Declared Value & Currency */}
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label htmlFor="field-shipment_value" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Shipment Declared Value
                </label>
                <input
                  id="field-shipment_value"
                  type="number"
                  value={formData.shipment_value}
                  onChange={e => updateField('shipment_value', e.target.value)}
                  placeholder="0.00"
                  className={inputClass()}
                />
              </div>
              <div>
                <label htmlFor="field-shipment_currency" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Currency
                </label>
                <select
                  id="field-shipment_currency"
                  value={formData.shipment_currency}
                  onChange={e => updateField('shipment_currency', e.target.value)}
                  className={inputClass()}
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>
            </div>

            {/* Pieces Count & Type */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="field-pieces" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Pieces <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  id="field-pieces"
                  type="number"
                  min="1"
                  value={formData.pieces}
                  onChange={e => updateField('pieces', e.target.value)}
                  className={inputClass(!!fieldErrors.pieces)}
                />
                {fieldErrors.pieces && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.pieces}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="field-pieces_type" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Package Type
                </label>
                <select
                  id="field-pieces_type"
                  value={formData.pieces_type}
                  onChange={e => updateField('pieces_type', e.target.value)}
                  className={inputClass()}
                >
                  <option value="DOX">DOX (Documents)</option>
                  <option value="SPX">SPX (Sample Parcel)</option>
                  <option value="BOX">BOX (Carton)</option>
                  <option value="PAL">PAL (Pallet)</option>
                </select>
              </div>
            </div>

            {/* Actual Weight & Unit */}
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label htmlFor="field-actual_weight" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5 flex items-center justify-between">
                  <span>Actual Weight <span className="text-rose-500 font-bold">*</span></span>
                  <span className="text-[10px] text-[var(--text-muted)] font-normal">Max 30 kg / parcel</span>
                </label>
                <input
                  id="field-actual_weight"
                  type="number"
                  step="0.01"
                  min="0.05"
                  max="30"
                  value={formData.actual_weight}
                  onChange={e => updateField('actual_weight', e.target.value)}
                  placeholder="1.0"
                  className={inputClass(!!fieldErrors.actual_weight)}
                />
                {fieldErrors.actual_weight && (
                  <p className="mt-1 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.actual_weight}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Unit
                </label>
                <input
                  type="text"
                  value="Kgs"
                  readOnly
                  className={inputClass(false, true)}
                />
              </div>
            </div>

            {/* Volumetric Weight & Charge Weight */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Volumetric Wt (Kg)
                </label>
                <input
                  type="text"
                  value={mainVolumetricWeight}
                  readOnly
                  className={inputClass(false, true)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Charge Weight (Kg) <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  type="text"
                  value={mainChargeWeight}
                  readOnly
                  className={cn(inputClass(false, true), 'font-bold text-[var(--brand-primary)]')}
                />
              </div>
            </div>

            {/* Additional Surcharges Checkboxes */}
            <div className="pt-2 border-t border-[var(--border-default)] space-y-2">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Special Handling Surcharges
              </span>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={formData.commercial}
                    onChange={e => updateField('commercial', e.target.checked)}
                    className="size-4 rounded border-[var(--border-default)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                  />
                  <span>Commercial Cargo</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={formData.oda}
                    onChange={e => updateField('oda', e.target.checked)}
                    className="size-4 rounded border-[var(--border-default)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                  />
                  <span>ODA (Out of Area)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={formData.medical_charges}
                    onChange={e => updateField('medical_charges', e.target.checked)}
                    className="size-4 rounded border-[var(--border-default)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                  />
                  <span>Medical Inspection</span>
                </label>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    
                    onClick={() => calculateRates(false)}
                    className="h-7 text-xs"
                  >
                    Rate Compare
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* ── 3. Pieces Details Panel (Interactive CRM Table) ──────────── */}
      <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-xs overflow-hidden">
        <header className={cn('px-4 py-3 border-b flex items-center justify-between', TONES.violet.tint, TONES.violet.tintBorder)}>
          <div className="flex items-center gap-2.5">
            <IconChip icon={Package} tone="violet" size="md" />
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Pieces Details (Multi-Box Entry)</h2>
              <p className="text-[11px] text-[var(--text-subtle)]">Dimensional weight calculation for multi-piece shipments</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {piecesList.length > 0 && (
              <Button
                variant="outline"
                
                onClick={handleApplyPiecesTotal}
                className="h-7 text-xs gap-1"
                title="Update main actual weight with sum of pieces"
              >
                Apply Totals to Weight
              </Button>
            )}
            <Tag tone={TONES.violet}>{piecesList.length} Pieces Added</Tag>
          </div>
        </header>

        <div className="p-4 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--bg-surface)] text-[var(--text-secondary)] border-b border-[var(--border-default)] text-[11px] font-semibold uppercase tracking-wider">
                <th className="py-2.5 px-3">Child AWB</th>
                <th className="py-2.5 px-3">Act Weight (Kg)</th>
                <th className="py-2.5 px-3">Pieces</th>
                <th className="py-2.5 px-3">Length (cm)</th>
                <th className="py-2.5 px-3">Breadth (cm)</th>
                <th className="py-2.5 px-3">Height (cm)</th>
                <th className="py-2.5 px-3">Vol Wt (Kg)</th>
                <th className="py-2.5 px-3">Charge Wt (Kg)</th>
                <th className="py-2.5 px-3 text-center w-16">Action</th>
              </tr>
            </thead>
            <tbody>
              {/* Entry Row */}
              <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface)]/50">
                <td className="p-2">
                  <input
                    type="text"
                    value={newPiece.childAwb}
                    onChange={e => handlePieceDimensionChange('childAwb', e.target.value)}
                    placeholder="AWB-001"
                    className="w-full text-xs rounded border border-[var(--border-default)] bg-[var(--bg-card)] px-2 py-1 focus:outline-none focus:border-[var(--brand-primary)]"
                  />
                </td>
                <td className="p-2">
                  <input
                    type="number"
                    step="0.01"
                    value={newPiece.actualWeight}
                    onChange={e => handlePieceDimensionChange('actualWeight', e.target.value)}
                    placeholder="1.0"
                    className="w-full text-xs rounded border border-[var(--border-default)] bg-[var(--bg-card)] px-2 py-1 focus:outline-none focus:border-[var(--brand-primary)]"
                  />
                </td>
                <td className="p-2">
                  <input
                    type="number"
                    min="1"
                    value={newPiece.pieces}
                    onChange={e => handlePieceDimensionChange('pieces', e.target.value)}
                    placeholder="1"
                    className="w-full text-xs rounded border border-[var(--border-default)] bg-[var(--bg-card)] px-2 py-1 focus:outline-none focus:border-[var(--brand-primary)]"
                  />
                </td>
                <td className="p-2">
                  <input
                    type="number"
                    value={newPiece.length}
                    onChange={e => handlePieceDimensionChange('length', e.target.value)}
                    placeholder="L"
                    className="w-full text-xs rounded border border-[var(--border-default)] bg-[var(--bg-card)] px-2 py-1 focus:outline-none focus:border-[var(--brand-primary)]"
                  />
                </td>
                <td className="p-2">
                  <input
                    type="number"
                    value={newPiece.width}
                    onChange={e => handlePieceDimensionChange('width', e.target.value)}
                    placeholder="W"
                    className="w-full text-xs rounded border border-[var(--border-default)] bg-[var(--bg-card)] px-2 py-1 focus:outline-none focus:border-[var(--brand-primary)]"
                  />
                </td>
                <td className="p-2">
                  <input
                    type="number"
                    value={newPiece.height}
                    onChange={e => handlePieceDimensionChange('height', e.target.value)}
                    placeholder="H"
                    className="w-full text-xs rounded border border-[var(--border-default)] bg-[var(--bg-card)] px-2 py-1 focus:outline-none focus:border-[var(--brand-primary)]"
                  />
                </td>
                <td className="p-2">
                  <input
                    type="text"
                    value={newPiece.volumetricWeight}
                    readOnly
                    className="w-full text-xs rounded border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-center text-[var(--text-muted)]"
                  />
                </td>
                <td className="p-2">
                  <input
                    type="text"
                    value={newPiece.chargeWeight}
                    readOnly
                    className="w-full text-xs rounded border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-center font-bold text-[var(--brand-primary)]"
                  />
                </td>
                <td className="p-2 text-center">
                  <Button
                    type="button"
                    
                    variant="primary"
                    onClick={handleAddPiece}
                    className="h-7 text-xs px-2 gap-1"
                  >
                    <Plus size={12} /> Add
                  </Button>
                </td>
              </tr>

              {/* Added Pieces List */}
              {piecesList.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-xs text-[var(--text-muted)]">
                    No custom child pieces added yet. Default single package configuration is active above.
                  </td>
                </tr>
              ) : (
                piecesList.map((piece, idx) => (
                  <tr key={idx} className="border-b border-[var(--border-default)] hover:bg-[var(--bg-hover)] transition-colors">
                    <td className="py-2.5 px-3 font-mono">{piece.childAwb || `AWB-${idx + 1}`}</td>
                    <td className="py-2.5 px-3">{piece.actualWeight} Kg</td>
                    <td className="py-2.5 px-3">{piece.pieces}</td>
                    <td className="py-2.5 px-3">{piece.length || '-'}</td>
                    <td className="py-2.5 px-3">{piece.width || '-'}</td>
                    <td className="py-2.5 px-3">{piece.height || '-'}</td>
                    <td className="py-2.5 px-3 font-mono text-[var(--text-subtle)]">{piece.volumetricWeight} Kg</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-[var(--brand-primary)]">{piece.chargeWeight} Kg</td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemovePiece(idx)}
                        className="p-1 rounded text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:bg-rose-500/15 dark:hover:bg-rose-950/30 transition-colors"
                        title="Delete piece"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── 4. Manifest GST & Commercial Performa (Collapsible Panel) ── */}
      <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-xs overflow-hidden">
        <header
          onClick={() => setShowManifestSection(!showManifestSection)}
          className={cn('px-4 py-3 border-b flex items-center justify-between cursor-pointer select-none', TONES.slate.tint, TONES.slate.tintBorder)}
        >
          <div className="flex items-center gap-2.5">
            <IconChip icon={Receipt} tone="slate" size="md" />
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Manifest & Customs GST Detail</h2>
              <p className="text-[11px] text-[var(--text-subtle)]">CSB export category, commercial invoice & performa list</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Tag tone={TONES.slate}>{formData.csb_type}</Tag>
            {showManifestSection ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </div>
        </header>

        {showManifestSection && (
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">CSB Type</label>
                <select
                  value={formData.csb_type}
                  onChange={e => updateField('csb_type', e.target.value)}
                  className={inputClass()}
                >
                  <option value="CSB 4">CSB 4 (Documents/Gift)</option>
                  <option value="CSB 5">CSB 5 (Commercial Export)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Invoice Date</label>
                <input
                  type="date"
                  value={formData.invoice_date}
                  onChange={e => updateField('invoice_date', e.target.value)}
                  className={inputClass()}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Term of Invoice</label>
                <select
                  value={formData.term_of_invoice}
                  onChange={e => updateField('term_of_invoice', e.target.value)}
                  className={inputClass()}
                >
                  <option value="FOB">FOB</option>
                  <option value="CIF">CIF</option>
                  <option value="C&F">C&F</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Department No.</label>
                <input
                  type="text"
                  value={formData.department_no}
                  onChange={e => updateField('department_no', e.target.value)}
                  placeholder="Dept ID"
                  className={inputClass()}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">GST Invoice?</label>
                <div className="flex rounded-lg border border-[var(--border-default)] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => updateField('gst_invoice', true)}
                    className={cn(
                      'flex-1 py-1.5 text-xs font-semibold transition-colors',
                      formData.gst_invoice ? 'bg-[var(--brand-primary)] text-white' : 'bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    )}
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => updateField('gst_invoice', false)}
                    className={cn(
                      'flex-1 py-1.5 text-xs font-semibold transition-colors',
                      !formData.gst_invoice ? 'bg-[var(--brand-primary)] text-white' : 'bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    )}
                  >
                    No
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Invoice No.</label>
                <input
                  type="text"
                  value={formData.invoice_no}
                  onChange={e => updateField('invoice_no', e.target.value)}
                  placeholder="INV-XXXX"
                  className={inputClass()}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Export Reason</label>
                <select
                  value={formData.export_reason}
                  onChange={e => updateField('export_reason', e.target.value)}
                  className={inputClass()}
                >
                  <option value="UNSOLICITED GIFT - NOT FOR SALE">UNSOLICITED GIFT - NOT FOR SALE</option>
                  <option value="COMMERCIAL SAMPLES">COMMERCIAL SAMPLES</option>
                  <option value="SALE OF GOODS">SALE OF GOODS</option>
                  <option value="RETURN FOR REPAIR">RETURN FOR REPAIR</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Invoice Format</label>
                <select
                  value={formData.format}
                  onChange={e => updateField('format', e.target.value)}
                  className={inputClass()}
                >
                  <option value="STANDARD">STANDARD DECLARATION</option>
                  <option value="CUSTOMS_FORM_12B">CUSTOMS FORM 12B (PHARMA)</option>
                  <option value="ANNEXURE_A">ANNEXURE A (COMMERCIAL)</option>
                </select>
              </div>
            </div>

            {/* Performa Items Table */}
            <div className="pt-2 border-t border-[var(--border-default)]">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                Customs Performa Item List
              </span>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[var(--bg-surface)] text-[var(--text-secondary)] border-b border-[var(--border-default)] text-[11px] font-semibold">
                      <th className="py-2 px-2.5">Box</th>
                      <th className="py-2 px-2.5">Pkg</th>
                      <th className="py-2 px-2.5">Description</th>
                      <th className="py-2 px-2.5">HS Code</th>
                      <th className="py-2 px-2.5">Qty</th>
                      <th className="py-2 px-2.5">Weight</th>
                      <th className="py-2 px-2.5">Unit</th>
                      <th className="py-2 px-2.5">Rate</th>
                      <th className="py-2 px-2.5">Amount</th>
                      <th className="py-2 px-2.5">IGST %</th>
                      <th className="py-2 px-2.5">IGST Amt</th>
                      <th className="py-2 px-2.5 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface)]/50">
                      <td className="p-1"><input type="text" value={newPerforma.boxNo} onChange={e => handlePerformaChange('boxNo', e.target.value)} className="w-12 text-xs rounded border border-[var(--border-default)] px-1.5 py-1" /></td>
                      <td className="p-1"><input type="text" value={newPerforma.package} onChange={e => handlePerformaChange('package', e.target.value)} className="w-16 text-xs rounded border border-[var(--border-default)] px-1.5 py-1" /></td>
                      <td className="p-1"><input type="text" value={newPerforma.description} onChange={e => handlePerformaChange('description', e.target.value)} placeholder="Description" className="w-32 text-xs rounded border border-[var(--border-default)] px-1.5 py-1" /></td>
                      <td className="p-1"><input type="text" value={newPerforma.hsCode} onChange={e => handlePerformaChange('hsCode', e.target.value)} placeholder="HS Code" className="w-20 text-xs rounded border border-[var(--border-default)] px-1.5 py-1" /></td>
                      <td className="p-1"><input type="number" value={newPerforma.quantity} onChange={e => handlePerformaChange('quantity', e.target.value)} className="w-14 text-xs rounded border border-[var(--border-default)] px-1.5 py-1 text-right" /></td>
                      <td className="p-1"><input type="number" value={newPerforma.weight} onChange={e => handlePerformaChange('weight', e.target.value)} className="w-14 text-xs rounded border border-[var(--border-default)] px-1.5 py-1 text-right" /></td>
                      <td className="p-1"><span className="text-xs px-2 text-[var(--text-muted)]">PCS</span></td>
                      <td className="p-1"><input type="number" value={newPerforma.rate} onChange={e => handlePerformaChange('rate', e.target.value)} className="w-16 text-xs rounded border border-[var(--border-default)] px-1.5 py-1 text-right" /></td>
                      <td className="p-1"><span className="text-xs px-2 font-mono">{newPerforma.amount}</span></td>
                      <td className="p-1"><input type="number" value={newPerforma.igstPercent} onChange={e => handlePerformaChange('igstPercent', e.target.value)} className="w-14 text-xs rounded border border-[var(--border-default)] px-1.5 py-1 text-right" /></td>
                      <td className="p-1"><span className="text-xs px-2 font-mono">{newPerforma.igstAmount}</span></td>
                      <td className="p-1 text-center">
                        <Button type="button"  variant="primary" onClick={handleAddPerforma} className="h-6 text-xs px-2">
                          Add
                        </Button>
                      </td>
                    </tr>
                    {performaList.map((perf, idx) => (
                      <tr key={idx} className="border-b border-[var(--border-default)] hover:bg-[var(--bg-hover)]">
                        <td className="py-2 px-2.5 font-mono">{perf.boxNo}</td>
                        <td className="py-2 px-2.5">{perf.package}</td>
                        <td className="py-2 px-2.5">{perf.description}</td>
                        <td className="py-2 px-2.5 font-mono">{perf.hsCode || '-'}</td>
                        <td className="py-2 px-2.5 text-right">{perf.quantity}</td>
                        <td className="py-2 px-2.5 text-right">{perf.weight}</td>
                        <td className="py-2 px-2.5">{perf.unit}</td>
                        <td className="py-2 px-2.5 text-right">₹{perf.rate}</td>
                        <td className="py-2 px-2.5 font-mono font-semibold text-right">₹{perf.amount}</td>
                        <td className="py-2 px-2.5 text-right">{perf.igstPercent}%</td>
                        <td className="py-2 px-2.5 font-mono text-right">₹{perf.igstAmount}</td>
                        <td className="py-2 px-2.5 text-center">
                          <button type="button" onClick={() => handleRemovePerforma(idx)} className="text-rose-500 hover:text-rose-700">
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ── 5. Billing & Charge Details (Collapsible Panel) ─────────── */}
      <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-xs overflow-hidden">
        <header
          onClick={() => setShowChargeSection(!showChargeSection)}
          className={cn('px-4 py-3 border-b flex items-center justify-between cursor-pointer select-none', TONES.teal.tint, TONES.teal.tintBorder)}
        >
          <div className="flex items-center gap-2.5">
            <IconChip icon={DollarSign} tone="teal" size="md" />
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Billing & Charge Details</h2>
              <p className="text-[11px] text-[var(--text-subtle)]">Customer invoice breakdown, tax schedule and total billed amount</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Tag tone={TONES.teal}>
              Total: ₹{selectedOption?.total || '0.00'}
            </Tag>
            {showChargeSection ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </div>
        </header>

        {showChargeSection && (
          <div className="p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Contract Charges</label>
              <input
                type="text"
                value={formData.contract_charges}
                onChange={e => updateField('contract_charges', e.target.value)}
                className={inputClass()}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Other Charges</label>
              <input
                type="text"
                value={formData.other_charges}
                onChange={e => updateField('other_charges', e.target.value)}
                className={inputClass()}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Surcharge</label>
              <input
                type="text"
                value={formData.surcharge}
                onChange={e => updateField('surcharge', e.target.value)}
                className={inputClass()}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">IGST (18%)</label>
              <input
                type="text"
                value={formData.igst}
                onChange={e => updateField('igst', e.target.value)}
                className={inputClass()}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">CGST / SGST</label>
              <input
                type="text"
                value={formData.cgst}
                onChange={e => updateField('cgst', e.target.value)}
                className={inputClass()}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Base Carrier Fee</label>
              <input
                type="text"
                value={`₹${selectedOption?.base_rate || '0.00'}`}
                readOnly
                className={inputClass(false, true)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Total Amount</label>
              <input
                type="text"
                value={`₹${selectedOption?.total || '0.00'}`}
                readOnly
                className={cn(inputClass(false, true), 'font-bold text-[var(--brand-primary)] text-sm')}
              />
            </div>
          </div>
        )}
      </section>

      {/* ── 6. Shipment Dispatch & Special Instructions Panel ─────────── */}
      <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-xs overflow-hidden">
        <header className={cn('px-4 py-3 border-b flex items-center justify-between', TONES.brand.tint, TONES.brand.tintBorder)}>
          <div className="flex items-center gap-2.5">
            <IconChip icon={Truck} tone="brand" size="md" />
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Shipment Finalization & Handling</h2>
              <p className="text-[11px] text-[var(--text-subtle)]">Payment mode, reference tracking numbers and operational directives</p>
            </div>
          </div>
          <Tag tone={TONES.brand}>Ready to Dispatch</Tag>
        </header>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Payment Type <span className="text-rose-500 font-bold">*</span>
            </label>
            <select
              value={formData.payment_type}
              onChange={e => updateField('payment_type', e.target.value)}
              className={inputClass()}
            >
              <option value="CASH (SOA)">CASH ON PICKUP (SOA)</option>
              <option value="CREDIT">MONTHLY CREDIT ACCOUNT</option>
              <option value="PREPAID">PREPAID ONLINE</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Customer Reference No.
            </label>
            <input
              type="text"
              value={formData.reference_no}
              onChange={e => updateField('reference_no', e.target.value)}
              placeholder="e.g. PO-98421 / REF-001"
              className={inputClass()}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Goods Content Summary
            </label>
            <input
              type="text"
              value={formData.content}
              onChange={e => updateField('content', e.target.value)}
              placeholder="e.g. Commercial documents"
              className={inputClass()}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Special Handling Directives
            </label>
            <input
              type="text"
              value={formData.instruction}
              onChange={e => updateField('instruction', e.target.value)}
              placeholder="e.g. Fragile, Urgent delivery"
              className={inputClass()}
            />
          </div>
        </div>
      </section>

      {/* ── Bottom Validation Error Banner (if any) ─────────────────── */}
      {validationError && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 text-rose-800 dark:text-rose-200 shadow-xs flex items-center justify-between gap-3 animate-in fade-in duration-200">
          <div className="flex items-center gap-2.5">
            <AlertCircle size={18} className="text-rose-600 dark:text-rose-400 shrink-0" />
            <p className="text-xs font-medium">{validationError}</p>
          </div>
          <Button
            variant="outline"
            
            onClick={() => {
              const firstKey = Object.keys(fieldErrors)[0];
              if (firstKey) {
                const el = document.getElementById(`field-${firstKey}`);
                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                el?.focus?.();
              }
            }}
            className="text-xs shrink-0"
          >
            Go to First Error
          </Button>
        </div>
      )}

      {/* ── Footer Actions Bar ──────────────────────────────────────── */}
      <footer className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)]/90 backdrop-blur-md shadow-lg">
        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-emerald-500" />
            AWB Desk: <strong className="text-[var(--text-primary)]">{formData.client_code}</strong>
          </span>
          <span>Manifest No: <strong className="text-[var(--text-primary)]">0</strong></span>
          <span>
            Tariff Rate:{' '}
            <strong className="text-emerald-600">
              {selectedOption ? `₹${selectedOption.total} (${selectedOption.courier_name})` : 'Unselected'}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={handleResetForm}
            className="gap-1.5"
          >
            <RefreshCw size={14} /> Clear Form
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={handleBookingSubmit}
            disabled={loading}
            className="gap-2 px-6 shadow-sm"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
            {loading ? 'Creating Consignment...' : 'Save & Dispatch Booking'}
          </Button>
        </div>
      </footer>
    </div>
  );
}

export default function CreateBookingSection() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center">
          <Loader2 className="size-8 animate-spin mx-auto text-emerald-600 mb-2" />
          <p className="text-xs text-[var(--text-muted)]">Loading booking terminal...</p>
        </div>
      }
    >
      <CreateBookingInner />
    </Suspense>
  );
}
