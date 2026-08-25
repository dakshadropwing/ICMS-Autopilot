<style>
	
	legend {
        background: inherit;
        font-family: "Montserrat", sans-serif;
        color: #fff !important;
        font-size: 12px;
        left: 0px;
        padding: 0 10px;
        position: absolute;
        top: -27px;
        font-weight: 400;
        width: 100% !important;
        border: none !important;
    }
	legend {
		background-color: #28a745 !important;
		font-weight: 600 !important;
		border-radius: 25px;
		z-index: 555;
		box-shadow: 1px 1px 5px 0px #606060;
    }
	.form-label {
		font-weight: 500 !important;
		color: #000000 !important;
		font-family: 'Montserrat', sans-serif;
		font-size: 12px;
		text-align: left !important;
		margin-bottom: unset;
		position: absolute;
		top: -9px;
		z-index: 9;
		background: #fff;
		min-height: 6px !important;
		width: auto;
		left: 15px;
		padding: 0px 2px !important;
		white-space: nowrap;
		max-width: unset;
		text-transform: capitalize;
	 }
	 
	.accordion-button{    
       padding: 5px !important;
	   color:#ffffff;
   }
   
}
</style>
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/AlertifyJS/1.13.1/css/alertify.min.css"  crossorigin="anonymous" referrerpolicy="no-referrer" />
<script src="https://cdnjs.cloudflare.com/ajax/libs/AlertifyJS/1.13.1/alertify.min.js"  crossorigin="anonymous" referrerpolicy="no-referrer"></script>
  <form class="form-horizontal " action="" method="POST" id="add_form" enctype="multipart/form-data">
	<div class="row">
					<div class="shadow-lg p-3 mb-2 bg-white rounded col-md-4 " >
					    
					   <div class="row">
							<div class="col-lg-12">
							  <legend>Shipper Details</legend>
								<div class="row ">
									<div class="mt-3 col-md-8 ">
										<label class="form-label" for="form-sm-input">Origin</label>
										<input class="form-control form-control-sm" type="text" id="shiporigin" name='shiporigin' value="India" placeholder="Origin">
									</div>
									<div class="mt-3 col-md-4">
										
										<input class="form-control form-control-sm" type="text" id="shiporigincode" name='shiporigincode' value="MAA" placeholder="Origincode" readonly>
									</div>
									
									<div class="mt-3 col-md-12">
										<label class="form-label" for="form-sm-input">Company / Name </label>
										<input class="form-control form-control-sm" type="text" id="shipname" name='shipname' value="<?= isset($shipper_data[0]['ship_name']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $shipper_data[0]['ship_name'])) : "" ?>" placeholder="Name">
									</div>
							
								
									<div class="mt-3 col-md-12">
										<label class="form-label" for="form-sm-input">Address 1</label>
										<input class="form-control form-control-sm" type="text"id="shipadd1" name='shipadd1' value="<?= isset($shipper_data[0]['ship_add1']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $shipper_data[0]['ship_add1'])) : "" ?>" placeholder="Address 1">
									</div>
									<div class="mt-3 col-md-12">
										<label class="form-label" for="form-sm-input">Address 2</label>
										<input class="form-control form-control-sm" type="text" id="shipadd2" name='shipadd2' value="<?= isset($shipper_data[0]['ship_add2']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $shipper_data[0]['ship_add2'])) : "" ?>" placeholder="Address 2">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">Pincode</label>
										<input class="form-control form-control-sm" type="text" id="shippin" name='shippin' value="<?= isset($shipper_data[0]['ship_pincode']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $shipper_data[0]['ship_pincode'])) : "" ?>" placeholder="Pincode">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">City</label>
										<input class="form-control form-control-sm" type="text" id="shipcity" name='shipcity' value="<?= isset($shipper_data[0]['ship_city']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $shipper_data[0]['ship_city'])) : "" ?>" placeholder="City">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">State</label>
										<input class="form-control form-control-sm" type="text" id="shipstate" name='shipstate' value="<?= isset($shipper_data[0]['ship_state']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $shipper_data[0]['ship_state'])) : "" ?>" placeholder="State">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">Telephone</label>
										<input class="form-control form-control-sm" type="text" id="shiptel" name='shiptel' value="<?= isset($shipper_data[0]['ship_tel']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $shipper_data[0]['ship_tel'])) : "" ?>" placeholder="Telephone">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">Mobile No.</label>
										<input class="form-control form-control-sm" type="text" id="shipmobile" name='shipmobile' value="<?= isset($shipper_data[0]['ship_mobile']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $shipper_data[0]['ship_mobile'])) : "" ?>" placeholder="Mobile No.">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">E-Mail</label>
										<input class="form-control form-control-sm" type="email" id="shipemail" name='shipemail' value="<?= isset($shipper_data[0]['ship_email']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $shipper_data[0]['ship_email'])) : "" ?>" placeholder="Email">
									</div>
								
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">KYC No.</label>
										<input class="form-control form-control-sm" type="text" id="shipdocno" name='shipdocno' value="<?= isset($shipper_data[0]['ship_kycno']) ?  $shipper_data[0]['ship_kycno'] : "" ?>" placeholder="Document No.">
									</div>
									
								</div>
					
							</div>
						</div>
					</div>
	<!---------------------------------------------------------------------------------------------------------------------------------------->				
					
					<div class="shadow-lg p-3 mb-2 bg-body rounded col-md-4 ">
					   <div class="row">
							<div class="col-lg-12">
							  <legend>Consignee Details</legend>
								<div class="row ">
									<div class="mt-3 col-md-8 ">
										<label class="form-label" for="form-sm-input">Destination</label>
										<input class="form-control form-control-sm" type="text" id="condest" name='condest' value="<?php echo $_GET['toid']; ?>" placeholder="Destination">
									</div>
									<div class="mt-3 col-md-4">
										<input class="form-control form-control-sm" type="text" id="condestcode" name='condestcode' value="<?php echo $_GET['toid']; ?>" readonly placeholder="Destinationcode">
									</div>
									
									<div class="mt-3 col-md-12">
										<label class="form-label" for="form-sm-input">Company / Name </label>
										<input class="form-control form-control-sm" type="text" id="conname" name='conname' value="<?= isset($receiver_data[0]['rec_name']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $receiver_data[0]['rec_name'])) : "" ?>" placeholder="Name">
									</div>
									
									
									<div class="mt-3 col-md-12">
										<label class="form-label" for="form-sm-input">Address 1</label>
										<input class="form-control form-control-sm" type="text"id="conadd1" name='conadd1' value="<?= isset($receiver_data[0]['rec_add1']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $receiver_data[0]['rec_add1'])) : "" ?>" placeholder="Address 1">
									</div>
									<div class="mt-3 col-md-12">
										<label class="form-label" for="form-sm-input">Address 2</label>
										<input class="form-control form-control-sm" type="text" id="conadd2" name='conadd2' value="<?= isset($receiver_data[0]['rec_add2']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $receiver_data[0]['rec_add2'])) : "" ?>" placeholder="Address 2">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">Pincode</label>
										<input class="form-control form-control-sm" type="text" id="conpin" name='conpin' value="<?= isset($receiver_data[0]['rec_pincode']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $receiver_data[0]['rec_pincode'])) : "" ?>" placeholder="Pincode">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">City</label>
										<input class="form-control form-control-sm" type="text" id="concity" name='concity' value="<?= isset($receiver_data[0]['rec_city']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $receiver_data[0]['rec_city'])) : "" ?>" placeholder="City">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">State</label>
										<input class="form-control form-control-sm" type="text" id="constate" name='constate' value="<?= isset($receiver_data[0]['rec_state']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $receiver_data[0]['rec_state'])) : "" ?>" placeholder="State">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">Telephone</label>
										<input class="form-control form-control-sm" type="text" id="contel" name='contel' value="<?= isset($receiver_data[0]['rec_tel']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $receiver_data[0]['rec_tel'])) : "" ?>" placeholder="Telephone">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">Mobile No.</label>
										<input class="form-control form-control-sm" type="text" id="conmobile" name='conmobile' value="<?= isset($receiver_data[0]['rec_mobile']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $receiver_data[0]['rec_mobile'])) : "" ?>" placeholder="Mobile No.">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">E-Mail</label>
										<input class="form-control form-control-sm" type="email" id="conemail" name='conemail' value="<?= isset($receiver_data[0]['rec_email']) ? output_escaping(str_replace('\r\n', '&#13;&#10;', $receiver_data[0]['rec_email'])) : "" ?>" placeholder="Email">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">Country</label>
										<input class="form-control form-control-sm" type="text" id="concountry" name='concountry' value="<?php echo $_GET['toid']; ?>" placeholder="Country" readonly>
									</div>
								
									
								</div>
					
							</div>
						</div>
					</div>
<!---------------------------------------------------------------------------------------------------------------------------------------->				
					
					<div class="shadow-lg p-3 mb-2 g-body rounded col-md-4">
					   <div class="row">
							<div class="col-lg-12">
							  <legend>Services Details</legend>
								<div class='row'>
									<div class="mt-3 col-md-6">
										<input class="form-control form-control-sm" type="text" id="productcode" name='productcode' value="ND" readonly placeholder="productcode">
									</div>
									
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">Actual Weight</label>
										<input class="form-control form-control-sm" type="number" id="weight" name='weight' step="0.01" readonly value="<?php echo $_GET['weight']; ?>" placeholder="actual weight">
									</div>
								</div>	
								    <div class="mt-3 col-md-12">
										<label class="form-label" for="form-sm-input">Amount</label>
										<input class="form-control form-control-sm" type="text"id="shipvalue" name='shipvalue' readonly value="<?php echo $_GET['rate']; ?>" placeholder="shipvalue">
									</div>
									
								<!--<div class="mt-3 col-md-8">
										<label class="form-label" for="form-sm-input">Vendor </label>
										<input class="form-control form-control-sm" type="text" id="vendor" name='vendor' placeholder="vendor" readonly>
									</div>
									<div class="mt-3 col-md-2">
										
										<input class="form-control form-control-sm" type="text" id="vendorcode" name='vendorcode' placeholder="vendorcode" readonly>
									</div>
									<div class="mt-3 col-md-2">
											
								
									<div class="mt-3 col-md-8">
										<label class="form-label" for="form-sm-input">Shipment Value</label>
										<input class="form-control form-control-sm" type="text"id="shipvalue" name='shipvalue' readonly value="<?= isset($fetched_data[0]['ship_value']) ?  $fetched_data[0]['ship_value'] : "0" ?>" placeholder="shipvalue">
									</div>
								
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">Pieces</label>
										<input class="form-control form-control-sm" type="number" id="pcs" name='pcs'  value="<?= isset($fetched_data[0]['ship_pcs']) ?  $fetched_data[0]['ship_pcs'] : "0" ?>" readonly placeholder="pcs">
									</div>
									<div class="shadow bg-body rounded  mt-3 col-md-6">
									    <input class="" type="checkbox" id="medicalcharges" name='medicalcharges' <?= isset($fetched_data[0]['ship_medical']) ?  ($fetched_data[0]['ship_medical']==1) ? 'checked':'' : "" ?> placeholder="medicalcharges"  >
										<label  for="form-sm-input">Is Medicine</label>
									</div>
									<div class="mt-3 col-md-8">
										<label class="form-label" for="form-sm-input">Actual Weight</label>
										<input class="form-control form-control-sm" type="number" id="weight" name='weight' step="0.01" readonly value="<?= isset($fetched_data[0]['ship_actweight']) ?  $fetched_data[0]['ship_actweight'] : "0" ?>" placeholder="actual weight">
									</div>
									<div class="mt-3 col-md-4">
										<input class="form-control form-control-sm" type="text" id="weighttype" name='weighttype' value='Kgs' placeholder="weighttype" readonly>
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">Volumetric Weight</label>
										<input class="form-control form-control-sm" type="number" id="vweight" readonly step="0.01" name='vweight' value="<?= isset($fetched_data[0]['ship_volweight']) ?  $fetched_data[0]['ship_volweight'] : "0" ?>" placeholder="vweight">
									</div>
									<div class="mt-3 col-md-6">
										<label class="form-label" for="form-sm-input">Charge Weight</label>
										<input class="form-control form-control-sm" type="number" id="chargeweight" readonly step="0.01" name='chargeweight' value="<?= isset($fetched_data[0]['ship_weight']) ? $fetched_data[0]['ship_weight'] : "0" ?>" placeholder="chargeweight">
									</div>
									<!--
									<div class="shadow bg-body rounded  mt-3 col-md-6">
										
										<input class="" type="checkbox" id="oda" name='oda' placeholder="Country"  >
										<label  for="form-sm-input">ODA</label>
									</div>
									<div class="shadow bg-body rounded  mt-3 col-md-6">
										
										<input class="" type="checkbox" id="medicalcharges" name='medicalcharges' placeholder="medicalcharges"  >
										<label  for="form-sm-input">Medical Charges</label>
									</div>-->
									
										
								<div class="mt-3 col-md-12">
									<label class="form-label" for="form-sm-input">Shipper Reference</label>
									<input class="form-control form-control-sm" type="text" id="referance" name="referance"  value="<?= isset($fetched_data[0]['pay_ref']) ? $fetched_data[0]['pay_ref'] : "" ?>">
								</div>
								<div class="mt-3 col-md-12">
									<label class="form-label" for="form-sm-input">Content Description</label>
									<input class="form-control form-control-sm" type="text" id="content" name="content" value="<?= isset($fetched_data[0]['inv_content']) ?  $fetched_data[0]['inv_content'] : "" ?>">
								</div>
								<div class="mt-3 col-md-6 mb-6">
									<label class="form-label" for="form-sm-input">Instruction</label>
									<input class="form-control form-control-sm" type="text" id="instruction" name="instruction" value="<?= isset($fetched_data[0]['inv_ins']) ?  $fetched_data[0]['inv_ins'] : "" ?>">
								</div>
						      	<div class="mt-3 col-md-12 ">
								    <button type="submit" class="btn btn-success btn-lg edit_btn" id="submit_btn"><?= (isset($fetched_data[0]['id'])) ? 'Update ' : 'Book Now' ?></button>
								</div>
							</div>
				
						</div>
					</div>
				</div>	
	</form>			
			</div>
			<script>
			   $(document).on('click', '.edit_btn', function() {
			   //    alert('sd');
     var $form = $('#add_form');
    var formData = new FormData($form[0]);
    formData.append('eoss', 'indexEOSS');
    
    
   // var formData = new FormData('#add_form');
 // formData.append(csrfName, csrfHash);
 alertify.set('notifier','position', 'top-right');
    $.ajax({
        type: 'POST',
        url: 'https://mycourierapp.com/shipment/generate/add_awb_web',
        data: formData,
        beforeSend: function() {
            $('.edit_btn').html('Please Wait..');
            $('.edit_btn').attr('disabled', true);
        },
        cache: false,
        contentType: false,
        processData: false,
        dataType: 'json',
        success: function(result) {
             $('.edit_btn').html('Book Now');
             $('.edit_btn').attr('disabled', false);
            //csrfName = result['csrfName'];
           // csrfHash = result['csrfHash'];
             alertify.success('Success message');
            if (result['error'] == true) {

                
                $('.edit_btn').html('Book Now');
                $('.edit_btn').attr('disabled', false);
                alertify.error(result['message']);

            } else {

               
               
               // setTimeout(function() { $('.modal').modal('hide'); }, 1000);
                //$('.table-striped').bootstrapTable('refresh');
                alertify.success( result['message']);
                $('.form-submit-event')[0].reset();
                if (window.location.href.indexOf("Login_screen") > -1) {
                    setTimeout(function() { location.reload(); }, 600);
                }
            }
          //  setTimeout(function() { location.reload(); }, 600);
        },
        error:function(result) {
             alertify.error('Error');
             $('.edit_btn').html('Book Now');
             $('.edit_btn').attr('disabled', false);
        }
    });
});
			</script>