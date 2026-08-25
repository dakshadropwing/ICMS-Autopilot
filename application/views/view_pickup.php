
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to        .app-bottom-nav {
            position: fixed;
            bottom: 0;
            left: 0;
            right: 0;
            background: rgba(255,255,255,0.9);
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
            padding: 1rem;
            border-top: 1px solid var(--app-light);
            z-index: 1000;
        }

        .progress-steps {
            display: flex;
            margin-bottom: 2rem;
            position: relative;
            padding: 0;
            list-style: none;
        }

        .progress-step {
            flex: 1;
            text-align: center;
            position: relative;
        }

        .step-dot {
            width: 24px;
            height: 24px;
            background: var(--app-light);
            border-radius: 50%;
            margin: 0 auto 0.5rem;
            position: relative;
            z-index: 1;
            transition: all 0.3s;
        }

        .step-label {
            font-size: 0.75rem;
            color: var(--app-gray);
            transition: all 0.3s;
        }

        .progress-step.active .step-dot {
            background: var(--app-primary);
            box-shadow: 0 0 0 4px rgba(74, 144, 226, 0.2);
        }

        .progress-step.active .step-label {
            color: var(--app-primary);
            font-weight: 500;
        }

        .progress-line {
            position: absolute;
            top: 12px;
            left: 0;
            right: 0;
            height: 2px;
            background: var(--app-light);
            z-index: 0;
        }

        /* Mobile-specific styles */
        @media (max-width: 768px) {
            body {
                padding-bottom: 5rem;
            }
            
            .form-section { 
                padding: 0.5rem 1rem;
                margin: 0;
                border-radius: 0;
            }
            
            /* Bottom sheet modal */
            .modal {
                background: rgba(0,0,0,0.3);
                backdrop-filter: blur(5px);
                -webkit-backdrop-filter: blur(5px);
            }
            
            .modal-dialog-bottom {
                position: fixed;
                left: 0;
                right: 0;
                bottom: 0;
                margin: 0;
                transform: translateY(100%);
                transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                z-index: 1050;
            }
            
            .modal.show .modal-dialog-bottom {
                transform: translateY(0);
            }
            
            .modal-content {
                border-bottom-left-radius: 0;
                border-bottom-right-radius: 0;
                border-top-left-radius: 20px;
                border-top-right-radius: 20px;
                padding-top: 0.5rem;
                max-height: 90vh;
                overflow-y: auto;
            }

            .modal-header {
                padding: 1rem 1rem 0.5rem;
                border: none;
            }

            .modal-header .modal-title {
                font-size: 1.25rem;
                font-weight: 600;
            }

            .modal-body {
                padding: 1rem;
            }

            .modal-footer {
                padding: 1rem;
                border-top: 1px solid var(--app-light);
                background: rgba(255,255,255,0.9);
                backdrop-filter: blur(10px);
                -webkit-backdrop-filter: blur(10px);
            }

            .modal-backdrop.show {
                opacity: 0.5;
                backdrop-filter: blur(5px);
                -webkit-backdrop-filter: blur(5px);
            }
            
            .modal-content::before {
                content: '';
                width: 40px;
                height: 4px;
                background: #e0e0e0;
                border-radius: 2px;
                position: absolute;
                top: 8px;
                left: 50%;
                transform: translateX(-50%);
            }
            
            /* Enhanced touch feedback */
            .btn:active, .form-control:active, .card:active {
                transform: scale(0.98);
            }
            
            /* Loading indicator */
            .loading-indicator {
                position: absolute;
                right: 10px;
                top: 50%;
                transform: translateY(-50%);
                width: 20px;
                height: 20px;
                border: 2px solid var(--app-primary);
                border-top-color: transparent;
                border-radius: 50%;
                animation: spin 0.8s linear infinite;
            }
            
            /* Improved input experience */
            input, select, textarea {
                font-size: 16px !important; /* Prevent iOS zoom */
            }
            
            .form-control {
                padding: 0.75rem;
            }
            
            /* Enhanced buttons */
            .btn {
                padding: 0.75rem 1.5rem;
                font-weight: 500;
            }
            
            /* Mobile-optimized cards */
            .address-card {
                padding: 1.25rem;
                margin-bottom: 1rem;
                transition: transform 0.2s, box-shadow 0.2s;
            }
            
            .address-card:active {
                transform: scale(0.98);
            }
        }
        
        /* Loading animation */
        @keyframes spin {
            to { transform: translateY(-50%) rotate(360deg); }
        }user-scalable=no">
    <meta name="theme-color" content="#4a90e2">
    <meta name="mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <title>Booking Request</title>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
    <link href="https://cdn.jsdelivr.net/npm/sweetalert2@11/dist/sweetalert2.min.css" rel="stylesheet">
    <style>
        :root {
            --app-primary: #4a90e2;
            --app-secondary: #6c63ff;
            --app-bg: #f8faff;
            --app-text: #2d3748;
            --app-gray: #a0aec0;
            --app-light: #edf2f7;
            --app-danger: #ff5757;
            --app-success: #48bb78;
            --app-radius: 12px;
            --app-shadow: 0 2px 8px rgba(0,0,0,0.06);
        }
        
        body { 
            background: var(--app-bg); 
            color: var(--app-text);
            -webkit-tap-highlight-color: transparent;
            overscroll-behavior: none;
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
            line-height: 1.5;
            -webkit-font-smoothing: antialiased;
        }
        
        .app-header {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            background: rgba(255,255,255,0.9);
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
            z-index: 1000;
            padding: 1rem;
            border-bottom: 1px solid var(--app-light);
        }

        .app-content {
            padding-top: 4rem;
            padding-bottom: 5rem;
        }

        .form-section { 
            background: transparent;
            padding: 0.5rem 1rem;
            margin: 0;
            max-width: 100%;
            min-height: calc(100vh - 4rem);
            transition: all 0.3s ease;
        }
        
        .form-title { 
            font-weight: 600; 
            margin-bottom: 0.5rem;
            color: var(--app-text);
            font-size: 1.25rem;
        }

        .form-subtitle {
            color: var(--app-gray);
            font-size: 0.875rem;
            margin-bottom: 1.5rem;
        }

        .section-card {
            background: #fff;
            border-radius: var(--app-radius);
            box-shadow: var(--app-shadow);
            padding: 1.25rem;
            margin-bottom: 1rem;
        }
        
        @media (min-width: 768px) {
            .form-section {
                margin: 2.5rem auto;
                max-width: 800px;
                min-height: auto;
                padding: 2.5rem;
            }
            .form-title {
                font-size: 1.75rem;
                margin-bottom: 2rem;
            }
        }
        .form-group {
            margin-bottom: 1.25rem;
            position: relative;
        }

        .form-label {
            font-size: 0.875rem;
            font-weight: 500;
            color: var(--app-text);
            margin-bottom: 0.5rem;
            display: block;
        }

        .form-control {
            border: 1.5px solid var(--app-light);
            border-radius: var(--app-radius);
            padding: 0.875rem 1rem;
            transition: all 0.2s;
            font-size: 1rem;
            width: 100%;
            background: #fff;
            color: var(--app-text);
        }

        .form-control:focus {
            border-color: var(--app-primary);
            box-shadow: 0 0 0 3px rgba(74, 144, 226, 0.1);
            outline: none;
        }

        .form-control::placeholder {
            color: var(--app-gray);
        }

        .input-icon {
            position: absolute;
            right: 1rem;
            top: 50%;
            transform: translateY(-50%);
            color: var(--app-gray);
        }

        .address-card {
            background: #fff;
            border-radius: var(--app-radius);
            padding: 1.25rem;
            margin-bottom: 1rem;
            border: 1.5px dashed var(--app-light);
            transition: all 0.2s;
            position: relative;
            overflow: hidden;
        }

        .address-card:active {
            transform: scale(0.98);
            border-color: var(--app-primary);
            background: var(--app-light);
        }

        .address-card.filled {
            border-style: solid;
            border-color: var(--app-primary);
        }

        .address-card .icon {
            position: absolute;
            right: -1rem;
            top: -1rem;
            font-size: 4rem;
            color: rgba(74, 144, 226, 0.1);
            transform: rotate(15deg);
        }

        .address-content {
            position: relative;
            z-index: 1;
        }

        .btn {
            border-radius: var(--app-radius);
            padding: 0.875rem 1.5rem;
            font-weight: 500;
            transition: all 0.2s;
            position: relative;
            overflow: hidden;
            font-size: 1rem;
        }

        .btn-primary {
            background: var(--app-primary);
            border: none;
            color: #fff;
        }

        .btn-primary:active {
            transform: scale(0.98);
            background: var(--app-secondary);
        }

        .btn .icon {
            margin-right: 0.5rem;
        }
        .section-title {
            font-size: 1.25rem;
            font-weight: 600;
            color: #2c3e50;
            margin: 2rem 0 1rem;
            padding-bottom: 0.5rem;
            border-bottom: 2px solid #f0f2f5;
        }
        .btn-primary {
            background: #4a90e2;
            border: none;
            padding: 0.625rem 1.25rem;
            border-radius: 8px;
            font-weight: 500;
            transition: all 0.3s;
        }
        .btn-primary:hover {
            background: #357abd;
            transform: translateY(-1px);
            box-shadow: 0 4px 12px rgba(74, 144, 226, 0.2);
        }
        .modal-content {
            border-radius: 15px;
            border: none;
        }
        .modal-header {
            border-bottom: 2px solid #f0f2f5;
            padding: 1.5rem;
        }
        .modal-body {
            padding: 1.5rem;
        }
        .modal-footer {
            border-top: 2px solid #f0f2f5;
            padding: 1.5rem;
        }
        label {
            font-weight: 500;
            color: #4a5568;
            margin-bottom: 0.5rem;
        }
        .address-card {
            background: #f8fafc;
            border: 1.5px dashed #cbd5e0;
            border-radius: 12px;
            padding: 1.5rem;
            cursor: pointer;
            transition: all 0.3s;
        }
        .address-card:hover {
            border-color: #4a90e2;
            background: #f0f7ff;
        }
        .address-filled {
            border-style: solid;
            border-color: #4a90e2;
            background: #fff;
        }
        .loading {
            position: relative;
        }
        .loading::after {
            content: '';
            position: absolute;
            top: 50%;
            right: 10px;
            transform: translateY(-50%);
            width: 20px;
            height: 20px;
            border: 2px solid #4a90e2;
            border-top-color: transparent;
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }
        @keyframes spin {
            to { transform: translateY(-50%) rotate(360deg); }
        }
        @media (max-width: 768px) {
            .form-section { 
                padding: 0.2rem;
                margin: 1rem;
            }
            .modal-dialog {
                margin: 0.5rem;
            }
        }
    </style>
</head>
<body>
<div class="app-header">
    <div class="d-flex justify-content-between align-items-center">
        <h1 class="form-title mb-0">
            <i class="fas fa-arrow-left me-2"></i>
            New Booking
        </h1>
        <button type="button" class="btn btn-icon">
            <i class="fas fa-ellipsis-v"></i>
        </button>
    </div>
</div>

<div class="container app-content">
    <div class="form-section">
       
        <?php if($this->session->flashdata('error')): ?>
            <div class="alert-card mb-3">
                <div class="d-flex align-items-center text-danger">
                    <i class="fas fa-exclamation-circle me-2"></i>
                    <?php echo $this->session->flashdata('error'); ?>
                </div>
            </div>
        <?php endif; ?>
        <?php echo form_open_multipart('https://mycourierapp.com/cron/awbsend/pickup'); ?>
        
        <div class="section-card">
            <h5 class="section-title">
                <i class="fas fa-user me-2"></i>
                Customer Details
            </h5>
            <div class="form-group">
                <label class="form-label">
                    Full Name
                    <span class="text-danger">*</span>
                </label>
                <div class="position-relative">
                    <input type="text" 
                           name="customer_name" 
                           class="form-control" 
                           placeholder="Enter your full name"
                           required>
                    <i class="fas fa-user input-icon"></i>
                </div>
            </div>
            
            <div class="form-group mb-0">
                <label class="form-label">
                    Mobile Number
                    <span class="text-danger">*</span>
                </label>
                <div class="position-relative">
                    <input type="tel" 
                           name="customer_mobile" 
                           class="form-control" 
                           placeholder="Enter mobile number"
                           pattern="[0-9]*"
                           inputmode="numeric"
                           required>
                    <i class="fas fa-phone input-icon"></i>
                </div>
            </div>
        </div>
                <div class="section-card">
                    <h5 class="section-title">
                        <i class="fas fa-paper-plane me-2"></i>
                        Pickup Address
                    </h5>
                    <div id="shipperCard" class="address-card">
                        <i class="fas fa-box icon"></i>
                        <div class="address-content" id="shipperCardContent">
                            <div class="d-flex align-items-center">
                                <i class="fas fa-plus-circle me-2 text-primary"></i>
                                <div>
                                    <div class="fw-medium">Add Pickup Address</div>
                                    <div class="text-muted small">Tap to enter sender's details</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Shipper Address Modal -->
                <div class="modal fade" id="shipperModal" tabindex="-1" aria-labelledby="shipperModalLabel" aria-hidden="true">
                    <div class="modal-dialog modal-lg">
                        <div class="modal-content">
                            <div class="modal-header">
                                <h5 class="modal-title" id="shipperModalLabel">Enter Shipper Address</h5>
                                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                            </div>
                            <div class="modal-body">
                                <div class="row">
                                    <div class="col-md-6 mb-2">
                                        <label>Name *</label>
                                        <input type="text" id="shipper_name" class="form-control">
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>Mobile No *</label>
                                        <input type="text" id="shipper_mobile" class="form-control">
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>Alternate Number</label>
                                        <input type="text" id="shipper_alt_mobile" class="form-control">
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>Email ID</label>
                                        <input type="email" id="shipper_email" class="form-control">
                                    </div>
                                    <div class="col-md-12 mb-2">
                                        <label>Address Line 1 *</label>
                                        <input type="text" id="shipper_address1" class="form-control" maxlength="50">
                                    </div>
                                    <div class="col-md-12 mb-2">
                                        <label>Address Line 2</label>
                                        <input type="text" id="shipper_address2" class="form-control" maxlength="50">
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>Pincode / Zipcode *</label>
                                        <input type="text" id="shipper_pincode" class="form-control" maxlength="10">
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>Country *</label>
                                        <input type="text" id="shipper_country" class="form-control" value="India">
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>State *</label>
                                        <input type="text" id="shipper_state" class="form-control" readonly>
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>City *</label>
                                        <input type="text" id="shipper_city" class="form-control" readonly>
                                    </div>
                                </div>
                            </div>
                            <div class="modal-footer">
                                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
                                <button type="button" class="btn btn-primary" id="saveShipperBtn">Save Address</button>
                            </div>
                        </div>
                    </div>
                </div>

            <!-- Hidden fields for shipper address -->
            <input type="hidden" name="shipper_pincode" id="shipper_pincode_hidden">
                <input type="hidden" name="shipper_name" id="shipper_name_hidden">
                <input type="hidden" name="shipper_mobile" id="shipper_mobile_hidden">
                <input type="hidden" name="shipper_alt_mobile" id="shipper_alt_mobile_hidden">
                <input type="hidden" name="shipper_email" id="shipper_email_hidden">
                <input type="hidden" name="shipper_address1" id="shipper_address1_hidden">
                <input type="hidden" name="shipper_address2" id="shipper_address2_hidden">
                <input type="hidden" name="shipper_city" id="shipper_city_hidden">
                <input type="hidden" name="shipper_state" id="shipper_state_hidden">
                <input type="hidden" name="shipper_country" id="shipper_country_hidden">
                <div class="section-card">
                    <h5 class="section-title">
                        <i class="fas fa-map-marker-alt me-2"></i>
                        Delivery Address
                    </h5>
                    <div id="receiverCard" class="address-card">
                        <i class="fas fa-map-pin icon"></i>
                        <div class="address-content" id="receiverCardContent">
                            <div class="d-flex align-items-center">
                                <i class="fas fa-plus-circle me-2 text-primary"></i>
                                <div>
                                    <div class="fw-medium">Add Delivery Address</div>
                                    <div class="text-muted small">Tap to enter receiver's details</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Receiver Address Modal -->
                <div class="modal fade" id="receiverModal" tabindex="-1" aria-labelledby="receiverModalLabel" aria-hidden="true">
                    <div class="modal-dialog modal-lg">
                        <div class="modal-content">
                            <div class="modal-header">
                                <h5 class="modal-title" id="receiverModalLabel">Enter Receiver Address</h5>
                                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                            </div>
                            <div class="modal-body">
                                <div class="row">
                                    <div class="col-md-6 mb-2">
                                        <label>Name *</label>
                                        <input type="text" id="receiver_name" class="form-control">
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>Mobile No *</label>
                                        <input type="text" id="receiver_mobile" class="form-control">
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>Alternate Number</label>
                                        <input type="text" id="receiver_alt_mobile" class="form-control">
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>Email ID</label>
                                        <input type="email" id="receiver_email" class="form-control">
                                    </div>
                                    <div class="col-md-12 mb-2">
                                        <label>Address Line 1 *</label>
                                        <input type="text" id="receiver_address1" class="form-control" maxlength="50">
                                    </div>
                                    <div class="col-md-12 mb-2">
                                        <label>Address Line 2</label>
                                        <input type="text" id="receiver_address2" class="form-control" maxlength="50">
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>Country *</label>
                                        <select id="receiver_country" class="form-control"></select>
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>Pincode / Zipcode *</label>
                                        <input type="text" id="receiver_pincode" class="form-control" maxlength="10">
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>State *</label>
                                        <input type="text" id="receiver_state" class="form-control" readonly>
                                    </div>
                                    <div class="col-md-6 mb-2">
                                        <label>City *</label>
                                        <input type="text" id="receiver_city" class="form-control" readonly>
                                    </div>
                                </div>
                            </div>
                            <div class="modal-footer">
                                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
                                <button type="button" class="btn btn-primary" id="saveReceiverBtn">Save Address</button>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Hidden fields for receiver address -->
                <input type="hidden" name="receiver_name" id="receiver_name_hidden">
                <input type="hidden" name="receiver_mobile" id="receiver_mobile_hidden">
                <input type="hidden" name="receiver_alt_mobile" id="receiver_alt_mobile_hidden">
                <input type="hidden" name="receiver_email" id="receiver_email_hidden">
                <input type="hidden" name="receiver_address1" id="receiver_address1_hidden">
                <input type="hidden" name="receiver_address2" id="receiver_address2_hidden">
                <input type="hidden" name="receiver_city" id="receiver_city_hidden">
                <input type="hidden" name="receiver_state" id="receiver_state_hidden">
                <input type="hidden" name="receiver_country" id="receiver_country_hidden">
                <input type="hidden" name="receiver_pincode" id="receiver_pincode_hidden">
        <h5>Shipment Details</h5>
        <div class="row mb-3">
            <div class="col-md-3 mb-2">
                <label>Weight (kg) *</label>
                <input type="number" step="0.01" name="weight" class="form-control" required>
            </div>
            <!-- Removed Length, Breadth, Width fields as requested -->
            <div class="col-md-3 mb-2">
                <label>No of Box *</label>
                <input type="number" name="no_of_box" class="form-control" required>
            </div>
            <div class="col-md-3 mb-2">
                <label>Pickup Date *</label>
                <input type="date" name="pickup_date" class="form-control" required>
            </div>
            <div class="col-md-3 mb-2">
                <label>Pickup Slot *</label>
                <select name="pickup_slot" class="form-control" required>
                    <option value="">Select Slot</option>
                    <option value="Morning">Morning</option>
                    <option value="Afternoon">Afternoon</option>
                    <option value="Evening">Evening</option>
                </select>
            </div>
        </div>
    <!-- Aadhar Card Attachment section removed -->
        <div class="text-center">
            <button type="submit" class="btn btn-primary btn-lg">Submit Booking</button>
        </div>
        <?php echo form_close(); ?>
    </div>
</div>
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>
<script>
// Populate all countries in receiver dropdown
const countryList = [
  "United Kingdom","United States","Afghanistan","Albania","Algeria","Andorra","Angola","Antigua and Barbuda","Argentina","Armenia","Australia","Austria","Azerbaijan","Bahamas","Bahrain","Bangladesh","Barbados","Belarus","Belgium","Belize","Benin","Bhutan","Bolivia","Bosnia and Herzegovina","Botswana","Brazil","Brunei","Bulgaria","Burkina Faso","Burundi","Cabo Verde","Cambodia","Cameroon","Canada","Central African Republic","Chad","Chile","China","Colombia","Comoros","Congo","Costa Rica","Croatia","Cuba","Cyprus","Czech Republic","Denmark","Djibouti","Dominica","Dominican Republic","Ecuador","Egypt","El Salvador","Equatorial Guinea","Eritrea","Estonia","Eswatini","Ethiopia","Fiji","Finland","France","Gabon","Gambia","Georgia","Germany","Ghana","Greece","Grenada","Guatemala","Guinea","Guinea-Bissau","Guyana","Haiti","Honduras","Hungary","Iceland","India","Indonesia","Iran","Iraq","Ireland","Israel","Italy","Jamaica","Japan","Jordan","Kazakhstan","Kenya","Kiribati","Kuwait","Kyrgyzstan","Laos","Latvia","Lebanon","Lesotho","Liberia","Libya","Liechtenstein","Lithuania","Luxembourg","Madagascar","Malawi","Malaysia","Maldives","Mali","Malta","Marshall Islands","Mauritania","Mauritius","Mexico","Micronesia","Moldova","Monaco","Mongolia","Montenegro","Morocco","Mozambique","Myanmar","Namibia","Nauru","Nepal","Netherlands","New Zealand","Nicaragua","Niger","Nigeria","North Korea","North Macedonia","Norway","Oman","Pakistan","Palau","Palestine","Panama","Papua New Guinea","Paraguay","Peru","Philippines","Poland","Portugal","Qatar","Romania","Russia","Rwanda","Saint Kitts and Nevis","Saint Lucia","Saint Vincent and the Grenadines","Samoa","San Marino","Sao Tome and Principe","Saudi Arabia","Senegal","Serbia","Seychelles","Sierra Leone","Singapore","Slovakia","Slovenia","Solomon Islands","Somalia","South Africa","South Korea","South Sudan","Spain","Sri Lanka","Sudan","Suriname","Sweden","Switzerland","Syria","Taiwan","Tajikistan","Tanzania","Thailand","Timor-Leste","Togo","Tonga","Trinidad and Tobago","Tunisia","Turkey","Turkmenistan","Tuvalu","Uganda","Ukraine","United Arab Emirates","United Kingdom","United States","Uruguay","Uzbekistan","Vanuatu","Vatican City","Venezuela","Vietnam","Yemen","Zambia","Zimbabwe"
];
const receiverCountry = document.getElementById('receiver_country');
countryList.forEach(c => {
  const opt = document.createElement('option');
  opt.value = c;
  opt.textContent = c;
  receiverCountry.appendChild(opt);
});

// Auto fetch city/state for India and US zipcodes
function fetchIndianPincode(pincode, cityInput, stateInput) {
    if (pincode.length === 6) {
        fetch('https://api.postalpincode.in/pincode/' + pincode)
            .then(res => res.json())
            .then(data => {
                if (data[0].Status === 'Success' && data[0].PostOffice && data[0].PostOffice.length > 0) {
                    cityInput.value = data[0].PostOffice[0].District;
                    stateInput.value = data[0].PostOffice[0].State;
                } else {
                    cityInput.value = '';
                    stateInput.value = '';
                }
            });
    } else {
        cityInput.value = '';
        stateInput.value = '';
    }
}
function fetchUSZip(zip, cityInput, stateInput) {
    if (zip.length === 5) {
        fetch('https://api.zippopotam.us/us/' + zip)
            .then(res => res.ok ? res.json() : null)
            .then(data => {
                if (data && data.places && data.places.length > 0) {
                    cityInput.value = data.places[0]["place name"];
                    stateInput.value = data.places[0]["state"];
                } else {
                    cityInput.value = '';
                    stateInput.value = '';
                }
            });
    } else {
        cityInput.value = '';
        stateInput.value = '';
    }
}
function fetchUKPostcode(postcode, cityInput, stateInput) {
    // Remove spaces and uppercase
    const clean = postcode.replace(/\s+/g, '').toUpperCase();
    if (clean.length >= 5) {
        fetch('https://api.postcodes.io/postcodes/' + clean)
            .then(res => res.ok ? res.json() : null)
            .then(data => {
                if (data && data.status === 200 && data.result) {
                    cityInput.value = data.result.admin_district || data.result.parish || '';
                    stateInput.value = data.result.region || data.result.admin_county || '';
                } else {
                    cityInput.value = '';
                    stateInput.value = '';
                }
            });
    } else {
        cityInput.value = '';
        stateInput.value = '';
    }
}

document.getElementById('shipper_pincode').addEventListener('input', function() {
    //document.getElementById('shipper_country').value("India");
    fetchIndianPincode(this.value, document.getElementById('shipper_city'), document.getElementById('shipper_state'));
});
document.getElementById('receiver_pincode').addEventListener('input', function() {
    const country = receiverCountry.value;
    if(country === 'India') {
        fetchIndianPincode(this.value, document.getElementById('receiver_city'), document.getElementById('receiver_state'));
    } else if(country === 'United States') {
        fetchUSZip(this.value, document.getElementById('receiver_city'), document.getElementById('receiver_state'));
    } else if(country === 'United Kingdom') {
        fetchUKPostcode(this.value, document.getElementById('receiver_city'), document.getElementById('receiver_state'));
    }
});
receiverCountry.addEventListener('change', function() {
    const country = this.value;
    if(country === 'India') {
        document.getElementById('receiver_state').readOnly = true;
        document.getElementById('receiver_city').readOnly = true;
        fetchIndianPincode(document.getElementById('receiver_pincode').value, document.getElementById('receiver_city'), document.getElementById('receiver_state'));
    } else if(country === 'United States') {
        document.getElementById('receiver_state').readOnly = true;
        document.getElementById('receiver_city').readOnly = true;
        fetchUSZip(document.getElementById('receiver_pincode').value, document.getElementById('receiver_city'), document.getElementById('receiver_state'));
    } else if(country === 'United Kingdom') {
        document.getElementById('receiver_state').readOnly = true;
        document.getElementById('receiver_city').readOnly = true;
        fetchUKPostcode(document.getElementById('receiver_pincode').value, document.getElementById('receiver_city'), document.getElementById('receiver_state'));
    } else {
        document.getElementById('receiver_state').readOnly = false;
        document.getElementById('receiver_city').readOnly = false;
        document.getElementById('receiver_state').value = '';
        document.getElementById('receiver_city').value = '';
    }
});
// Shipper modal logic
document.getElementById('shipperCard').addEventListener('click', function() {
    var modal = new bootstrap.Modal(document.getElementById('shipperModal'));
    document.getElementById('shipper_name').value = document.getElementById('shipper_name_hidden').value;
    document.getElementById('shipper_mobile').value = document.getElementById('shipper_mobile_hidden').value;
    document.getElementById('shipper_alt_mobile').value = document.getElementById('shipper_alt_mobile_hidden').value;
    document.getElementById('shipper_email').value = document.getElementById('shipper_email_hidden').value;
    document.getElementById('shipper_address1').value = document.getElementById('shipper_address1_hidden').value;
    document.getElementById('shipper_address2').value = document.getElementById('shipper_address2_hidden').value;
    document.getElementById('shipper_city').value = document.getElementById('shipper_city_hidden').value;
    document.getElementById('shipper_state').value = document.getElementById('shipper_state_hidden').value;
    document.getElementById('shipper_country').value = document.getElementById('shipper_country_hidden').value;
    document.getElementById('shipper_pincode').value = document.getElementById('shipper_pincode_hidden').value;
    modal.show();
});
document.getElementById('saveShipperBtn').addEventListener('click', function() {
    var required = ['shipper_name','shipper_mobile','shipper_address1','shipper_city','shipper_state','shipper_country','shipper_pincode'];
    var valid = true;
    required.forEach(function(id) {
        if (!document.getElementById(id).value.trim()) valid = false;
    });
    if (!valid) {
        Swal.fire({
            icon: 'warning',
            title: 'Missing Fields',
            text: 'Please fill all required fields.',
            confirmButtonText: 'OK'
        });
        return;
    }
     if (document.getElementById('shipper_address1').value.length > 50) {
        Swal.fire({
            icon: 'warning',
            title: 'Address Too Long',
            text: 'Pickup Address Line 1 must be 50 characters or less.',
            confirmButtonText: 'OK'
        });
        return;
    }
     if (document.getElementById('shipper_address2').value.length > 50) {
        Swal.fire({
            icon: 'warning',
            title: 'Address Too Long',
            text: 'Pickup Address Line 1 must be 50 characters or less.',
            confirmButtonText: 'OK'
        });
        return;
    }
    document.getElementById('shipper_name_hidden').value = document.getElementById('shipper_name').value;
    document.getElementById('shipper_mobile_hidden').value = document.getElementById('shipper_mobile').value;
    document.getElementById('shipper_alt_mobile_hidden').value = document.getElementById('shipper_alt_mobile').value;
    document.getElementById('shipper_email_hidden').value = document.getElementById('shipper_email').value;
    document.getElementById('shipper_address1_hidden').value = document.getElementById('shipper_address1').value;
    document.getElementById('shipper_address2_hidden').value = document.getElementById('shipper_address2').value;
    document.getElementById('shipper_city_hidden').value = document.getElementById('shipper_city').value;
    document.getElementById('shipper_state_hidden').value = document.getElementById('shipper_state').value;
    document.getElementById('shipper_country_hidden').value = document.getElementById('shipper_country').value;
    document.getElementById('shipper_pincode_hidden').value = document.getElementById('shipper_pincode').value;
    var html = '<div><strong>' + document.getElementById('shipper_name').value + '</strong></div>' +
        '<div>' + document.getElementById('shipper_address1').value + (document.getElementById('shipper_address2').value ? ', ' + document.getElementById('shipper_address2').value : '') + '</div>' +
        '<div>' + document.getElementById('shipper_city').value + ', ' + document.getElementById('shipper_state').value + ', ' + document.getElementById('shipper_country').value + ' - ' + document.getElementById('shipper_pincode').value + '</div>' +
        '<div>Mobile: ' + document.getElementById('shipper_mobile').value + (document.getElementById('shipper_alt_mobile').value ? ' / ' + document.getElementById('shipper_alt_mobile').value : '') + '</div>' +
        (document.getElementById('shipper_email').value ? '<div>Email: ' + document.getElementById('shipper_email').value + '</div>' : '');
    document.getElementById('shipperCardContent').innerHTML = html;
    var modal = bootstrap.Modal.getInstance(document.getElementById('shipperModal'));
    modal.hide();
});

// Receiver modal logic
document.getElementById('receiverCard').addEventListener('click', function() {
    var modal = new bootstrap.Modal(document.getElementById('receiverModal'));
    document.getElementById('receiver_name').value = document.getElementById('receiver_name_hidden').value;
    document.getElementById('receiver_mobile').value = document.getElementById('receiver_mobile_hidden').value;
    document.getElementById('receiver_alt_mobile').value = document.getElementById('receiver_alt_mobile_hidden').value;
    document.getElementById('receiver_email').value = document.getElementById('receiver_email_hidden').value;
    document.getElementById('receiver_address1').value = document.getElementById('receiver_address1_hidden').value;
    document.getElementById('receiver_address2').value = document.getElementById('receiver_address2_hidden').value;
    document.getElementById('receiver_city').value = document.getElementById('receiver_city_hidden').value;
    document.getElementById('receiver_state').value = document.getElementById('receiver_state_hidden').value;
    document.getElementById('receiver_country').value = document.getElementById('receiver_country_hidden').value;
    document.getElementById('receiver_pincode').value = document.getElementById('receiver_pincode_hidden').value;
    modal.show();
});
document.getElementById('saveReceiverBtn').addEventListener('click', function() {
    var required = ['receiver_name','receiver_mobile','receiver_address1','receiver_city','receiver_state','receiver_country','receiver_pincode'];
    var valid = true;
    required.forEach(function(id) {
        if (!document.getElementById(id).value.trim()) valid = false;
    });
    if (!valid) {
        Swal.fire({
            icon: 'warning',
            title: 'Missing Fields',
            text: 'Please fill all required fields.',
            confirmButtonText: 'OK'
        });
        return;
    }
       if (document.getElementById('receiver_address1').value.length > 50) {
        Swal.fire({
            icon: 'warning',
            title: 'Address Too Long',
            text: 'Receiver Address Line 1 must be 50 characters or less.',
            confirmButtonText: 'OK'
        });
        return;
    }
     if (document.getElementById('receiver_address2').value.length > 50) {
        Swal.fire({
            icon: 'warning',
            title: 'Address Too Long',
            text: 'Receiver Address Line 1 must be 50 characters or less.',
            confirmButtonText: 'OK'
        });
        return;
    }
    document.getElementById('receiver_name_hidden').value = document.getElementById('receiver_name').value;
    document.getElementById('receiver_mobile_hidden').value = document.getElementById('receiver_mobile').value;
    document.getElementById('receiver_alt_mobile_hidden').value = document.getElementById('receiver_alt_mobile').value;
    document.getElementById('receiver_email_hidden').value = document.getElementById('receiver_email').value;
    document.getElementById('receiver_address1_hidden').value = document.getElementById('receiver_address1').value;
    document.getElementById('receiver_address2_hidden').value = document.getElementById('receiver_address2').value;
    document.getElementById('receiver_city_hidden').value = document.getElementById('receiver_city').value;
    document.getElementById('receiver_state_hidden').value = document.getElementById('receiver_state').value;
    document.getElementById('receiver_country_hidden').value = document.getElementById('receiver_country').value;
    document.getElementById('receiver_pincode_hidden').value = document.getElementById('receiver_pincode').value;
    var html = '<div><strong>' + document.getElementById('receiver_name').value + '</strong></div>' +
        '<div>' + document.getElementById('receiver_address1').value + (document.getElementById('receiver_address2').value ? ', ' + document.getElementById('receiver_address2').value : '') + '</div>' +
        '<div>' + document.getElementById('receiver_city').value + ', ' + document.getElementById('receiver_state').value + ', ' + document.getElementById('receiver_country').value + ' - ' + document.getElementById('receiver_pincode').value + '</div>' +
        '<div>Mobile: ' + document.getElementById('receiver_mobile').value + (document.getElementById('receiver_alt_mobile').value ? ' / ' + document.getElementById('receiver_alt_mobile').value : '') + '</div>' +
        (document.getElementById('receiver_email').value ? '<div>Email: ' + document.getElementById('receiver_email').value + '</div>' : '');
    document.getElementById('receiverCardContent').innerHTML = html;
    var modal = bootstrap.Modal.getInstance(document.getElementById('receiverModal'));
    modal.hide();
});

// Form submission with OTP verification

document.querySelector('form').addEventListener('submit', function(e) {
    // Prevent form submit if shipper or receiver address not filled (already handled below)
    // Show loading and submit form via AJAX for SweetAlert2 feedback
    e.preventDefault();
    // Validate shipper/receiver (let the next handler show SweetAlert2 if needed)
    if (
        !document.getElementById('shipper_name_hidden').value ||
        !document.getElementById('shipper_mobile_hidden').value ||
        !document.getElementById('shipper_address1_hidden').value ||
        !document.getElementById('shipper_city_hidden').value ||
        !document.getElementById('shipper_state_hidden').value ||
        !document.getElementById('shipper_country_hidden').value ||
        !document.getElementById('shipper_pincode_hidden').value
    ) return;
    if (
        !document.getElementById('receiver_name_hidden').value ||
        !document.getElementById('receiver_mobile_hidden').value ||
        !document.getElementById('receiver_address1_hidden').value ||
        !document.getElementById('receiver_city_hidden').value ||
        !document.getElementById('receiver_state_hidden').value ||
        !document.getElementById('receiver_country_hidden').value ||
        !document.getElementById('receiver_pincode_hidden').value
    ) return;

    Swal.fire({
        title: 'Submitting Booking',
        html: 'Please wait...',
        allowOutsideClick: false,
        didOpen: () => {
            Swal.showLoading();
        }
    });

    const form = this;
    const formData = new FormData(form);
    fetch(form.action, {
        method: 'POST',
        body: formData
    })
    .then(async response => {
        let data;
        try { data = await response.json(); } catch { data = {}; }
        if (!response.ok) {
            throw new Error(data.message || 'Booking submission failed');
        }
        Swal.fire({
            icon: 'success',
            title: 'Success!',
            text: 'Your booking has been submitted successfully \n AWBNO '+data.awbno,
            confirmButtonText: 'OK'
        }).then(() => {
            window.location.href = 'https://uniex.in';
        });
    })
    .catch(error => {
        Swal.fire({
            icon: 'error',
            title: 'Error',
            text: error.message || 'Something went wrong',
            confirmButtonText: 'OK'
        });
    });
});

// Prevent form submit if shipper or receiver address not filled
document.querySelector('form').addEventListener('submit', function(e) {
    if (!document.getElementById('shipper_name_hidden').value || !document.getElementById('shipper_mobile_hidden').value || !document.getElementById('shipper_address1_hidden').value || !document.getElementById('shipper_city_hidden').value || !document.getElementById('shipper_state_hidden').value || !document.getElementById('shipper_country_hidden').value || !document.getElementById('shipper_pincode_hidden').value) {
        Swal.fire({
            icon: 'warning',
            title: 'Shipper Address Required',
            text: 'Please enter shipper address.',
            confirmButtonText: 'OK'
        });
        e.preventDefault();
    }
    if (!document.getElementById('receiver_name_hidden').value || !document.getElementById('receiver_mobile_hidden').value || !document.getElementById('receiver_address1_hidden').value || !document.getElementById('receiver_city_hidden').value || !document.getElementById('receiver_state_hidden').value || !document.getElementById('receiver_country_hidden').value || !document.getElementById('receiver_pincode_hidden').value) {
        Swal.fire({
            icon: 'warning',
            title: 'Receiver Address Required',
            text: 'Please enter receiver address.',
            confirmButtonText: 'OK'
        });
        e.preventDefault();
    }
});

// Mobile app-like touch feedback
document.querySelectorAll('.btn, .form-control, .card').forEach(element => {
    element.addEventListener('touchstart', function() {
        this.style.opacity = '0.7';
    });
    element.addEventListener('touchend', function() {
        this.style.opacity = '1';
    });
});

// Prevent zooming on iOS
document.addEventListener('gesturestart', function(e) {
    e.preventDefault();
});

// Show loading indicator for address lookups
function showAddressLookupLoading(input) {
    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'loading-indicator';
    input.parentNode.appendChild(loadingDiv);
}

function hideAddressLookupLoading(input) {
    const loadingDiv = input.parentNode.querySelector('.loading-indicator');
    if (loadingDiv) {
        loadingDiv.remove();
    }
}

// Bottom sheet for mobile
if (window.innerWidth < 768) {
    const modals = document.querySelectorAll('.modal');
    modals.forEach(modal => {
        modal.querySelector('.modal-dialog').classList.add('modal-dialog-bottom');
    });
}
</script>

<!-- Add SweetAlert2 -->
<script src="https://cdn.jsdelivr.net/npm/sweetalert2@11"></script>

<!-- Add additional mobile-specific meta tags -->
<script>
    // Add iOS status bar color
    const metaStatusBar = document.createElement('meta');
    metaStatusBar.setAttribute('name', 'apple-mobile-web-app-status-bar-style');
    metaStatusBar.setAttribute('content', 'black-translucent');
    document.head.appendChild(metaStatusBar);

    // Add mobile web app capable
    const metaWebApp = document.createElement('meta');
    metaWebApp.setAttribute('name', 'apple-mobile-web-app-capable');
    metaWebApp.setAttribute('content', 'yes');
    document.head.appendChild(metaWebApp);
</script>
</body>
</html>
