<!--Slider Start-->
<style>
.inp {
    border:none;
    border-bottom: 1px solid #454B1B;
    padding: 5px 10px;
    outline: none;
 }

[placeholder]:focus::-webkit-input-placeholder {
    transition: text-indent 0.4s 0.4s ease; 
    text-indent: -100%;
    opacity: 1;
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
</style>
<div class=" p-3" style="background-image:url(<?php echo base_url(); ?>public/uploads/);" >

        <div class="row">
            <div class="col-md-12">
                <div class="card card-info ">
                    <div class="card-body">
                        <h4 class="text-success">Shipping Rates</h4>
                         <form action='/home/get_rate/' action='get'>
                        <div class="tab-content" id="pills-tabContent">
                            <div class="tab-pane fade show active" id="pills-home" role="tabpanel" aria-labelledby="pills-home-tab">
                                <div class="row">
                                   	<div class="col-md-6 mb-3">
    									<label class="form-label" for="form-sm-input">From </label>
    									 <select class='form-control form-control-sm ' name='from' id='from' required>
                                                    <option value="India">India</option>
                                                 
                                         </select>
    								</div>
                                    <div class="col-md-6 mb-3">
    									<label class="form-label " for="form-sm-input">To</label>
    									 <select class='form-control form-control-sm select2 ' name='toid' id='toid' required>
    									   
    									      <option value="Australia"> Australia</option>
                                                   <?php foreach ($country as $countrylist) {  ?>
                                                     <option value="<?php echo $countrylist['name']; ?>"> <?php echo $countrylist['name']; ?></option>
                                                     <?php } ?>
                                         </select>
    								</div>
                                </div>
                                <div class="row mb-3">
                                   	<div class="col-md-6 ">
										<label class="form-label" for="form-sm-input">Weight</label>
										<input class="form-control form-control-sm" type="number" step='0.01' id="weight" name='weight' value="" placeholder="Weight" required>
									</div>
                                   
    									<input type='hidden'  name='type' id='type' value='ND' >
                                    <div class="col-md-6 ">
    									<label class="form-label" for="form-sm-input">Mobile number</label>
    										<input class="form-control form-control-sm" type="text"  id="phone" name='phone' minlength="10" value="" placeholder="Mobile Number" required>
    									
    								</div>
    								
    						</div>	
    							  <div class="row mb-3">
    							     	<div class="col-md-6 mb-3">
    									<label class="form-label" for="form-sm-input">Email</label>
    										<input class="form-control form-control-sm" type="text"  id="email" name='email' minlength="5" value="" placeholder="Email id" required>
    									
    								</div>
    							
    							</div>	 
    							      
                                   <button type="submit" class="btn btn-success" id="submit_btn"> Get Quote</button>
                                   
                                 
                             </div>
                        </div>
                         </form>
                    </div>
                </div>
            </div>
        </div>
    </div>

<style>
table {
  border-collapse: collapse;
  width: 100%;
  border: 1px solid #ddd;
}

th, td {
  text-align: left;
  padding: 16px;
}
</style>  


	<div class=" p-3" style="background-image:url(<?php echo base_url(); ?>public/uploads/<?php echo $sliders[0]['photo']; ?>);" >

        <div class="row">
                <div class="col-md-12">
                    <div class="card card-info ">
                        <div class="card-body">
                            <form action='http://uniexcourierandcargo.com/Track/tracking/' action='get'>
                                <div class="form-track-group input-group col-12">
                                    <div class="container">
                                        <h4 class="text-success">Track your Shipment</h4>
                                        <i style="font-size:24px" class="fa p-3">&#xf029;</i>
                                        <input class="inp col-10" name='awb' placeholder="Track your shipment" required/>
                                        <p>Separate multiple tracking numbers with a space or comma. </p>
                                    </div>
                                    <br>
                                    <div class="button-df">
                                        <button type="submit" class="btn btn-success" id="submit_btn"> Search </button>
                                    </div>
                                 </div>
                            </form>
                        </div>
                    </div>
                </div>

        </div>
    </div>