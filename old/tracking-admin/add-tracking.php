<?php require_once "includes/header.php"; ?>  
    
<div class="main">

    <div class="container">


      <div class="row">
      	
      	<div class="col-md-12">
      		
      		<div class="widget stacked">
	<?php if($_GET['msg'] == 'exist') { ?>
				 <div class="alert alert-warning">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Sorry, Username Already Existed.
				</div>
				<?php } ?>
				<?php if($_GET['msg'] == 'update') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Updated Successfully..!
				</div>
				<?php } ?>	
				<?php if($_GET['msg'] == 'add') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Added Successfully..!
				</div>
				<?php } ?>
      			<div class="widget-header">
					
					<h3>Add/Update Tracking</h3>
                    <a href="tracking.php"><button style="float:right; margin:2px;" class="btn btn-success "><< Back</button></a>
				</div> <!-- /widget-header -->
				
				<div class="widget-content">
                 <form method="post" id="form" class="form-horizontal col-md-4" enctype="multipart/form-data">
								<?php if(isset($_GET['id'])) { $id = $_GET['id']; 
								$sql = $con->query("select * from `tracking` where `entry_id` = $id");
								
								$res = $sql->fetch(PDO::FETCH_OBJ);
								?>
								<input type="hidden" name="act" value="<?php echo $id; ?>" />
								
								<?php } ?>

						
						<fieldset>
						    <div class="form-group">
						      <label for="name" class="col-lg-4">Date</label>

								<div class="col-lg-8">
						 <input type="text" name="date" id="date1" class="form-control" value="<?php echo stripslashes($res->date); ?>"  >
								</div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">AWB No</label>

								<div class="col-lg-8">
						 <input type="text" name="awb_no" id="awb_no" class="form-control" value="<?php echo stripslashes($res->awb_no); ?>"  >
								</div>
						    </div>

						     <div class="form-group">
						      <label for="name" class="col-lg-4">FWD No</label>

								<div class="col-lg-8">
						 <input type="text" name="fwd_no" id="fwd_no" class="form-control" value="<?php echo stripslashes($res->fwd_no); ?>"  >
								</div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">Shipper Name</label>

								<div class="col-lg-8">
						 <input type="text" name="customer_name" id="customer_name" class="form-control" value="<?php echo stripslashes($res->customer_name); ?>"  >
								</div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">Destination</label>

								<div class="col-lg-8">
						 <!-- <input type="text" name="destination" id="destination" class="form-control" value="<?php echo stripslashes($res->destination); ?>"  > -->
						 <select name="destination" id="destination" class="form-control" >
						 <option value="">Select Destination</option>
						 <?php 
						 $countries = $con->query("select * from countries order by country");
						 while($country = $countries->fetch(PDO::FETCH_OBJ)) {
						 ?>
						 <option value="<?php echo $country->country; ?>" <?php if($country->country == $res->destination) { ?> selected=selected <?php } ?>><?php echo $country->country; ?></option>
						 <?php } ?>
						 </select>
								</div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">DOX/NDO</label>

								<div class="col-lg-8">
						 <input type="text" name="dox" id="dox" class="form-control" value="<?php echo stripslashes($res->dox); ?>"  >
								</div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">Vendor</label>

								<div class="col-lg-8">
						 <select name="vendor" class="form-control">
						 	<option value="">Select Vendor</option>
						 	<?php 
						 	$vendors = $con->query("select * from vendors order by name");
						 	while($vendor = $vendors->fetch(PDO::FETCH_OBJ)) {
						 	?>
						 	<option value="<?php echo $vendor->name; ?>" <?php if($res->vendor == $vendor->name) { ?> selected=selected <?php } ?>><?php echo $vendor->name; ?></option>
						 	<?php } ?>
						 </select>
								</div>
						    </div>
						    <div class="form-group">
						      <label for="name" class="col-lg-4">Weight</label>

								<div class="col-lg-8">
						 <input type="text" name="weight" id="weight" class="form-control" value="<?php echo stripslashes($res->weight); ?>"  >
								</div>
						    </div>
						    <div class="form-group">
						      <label for="name" class="col-lg-4">Delivery Status</label>

								<div class="col-lg-8">
						<!--  <input type="text" name="delivery_status" id="delivery_status" class="form-control" value="<?php echo stripslashes($res->delivery_status); ?>"  > -->

						<select name="delivery_status" id="delivery_status" class="form-control" >
						 <option value="">Select Delivery Status</option>
						 <?php 
						 $dstatus = $con->query("select * from status order by status");
						 while($status = $dstatus->fetch(PDO::FETCH_OBJ)) {
						 ?>
						 <option value="<?php echo $status->status; ?>" <?php if($status->status == $res->delivery_status) { ?> selected=selected <?php } ?>><?php echo $status->status; ?></option>
						 <?php } ?>
						 </select>

								</div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">Payment</label>

								<div class="col-lg-8">
						 <input type="radio" name="payment" value="Cash" <?php if($res->payment == 'Cash') { ?> checked=checked <?php } ?>> Cash
						 <input type="radio" name="payment" value="Credit" <?php if($res->payment == 'Credit') { ?> checked=checked <?php } ?>> Credit
								</div>
						    </div>

				          <div class="form-group">
						      <label for="name" class="col-lg-4">Delivery Date&Time</label>

								<div class="col-lg-8">
						 <input type="text" name="delivery_date_time" id="delivery_date_time" class="form-control" value="<?php echo stripslashes($res->delivery_date_time); ?>"  >
								</div>
						    </div>
						    <div class="form-group">
						      <label for="name" class="col-lg-4">Received Name</label>

								<div class="col-lg-8">
						 <input type="text" name="received_name" id="received_name" class="form-control" value="<?php echo stripslashes($res->received_name); ?>"  >
								</div>
						    </div>

						    <div class="form-group">
						    	<div class="col-lg-4"></div>

						    	<div class="col-lg-8">
						      <button name="submit" type="submit" class="btn btn-success"> Add/Update</button>
						  </div>
						    </div>
						  </fieldset>
						</form>

				</div> <!-- /widget-content -->
					
			</div> <!-- /widget -->					
			
	    </div> <!-- /col-md-12 -->     	
      	
      	
      </div> <!-- /row -->




    </div> <!-- /container -->
    
</div> <!-- /main -->
    

<?php require_once "includes/footer.php"; ?>
<?php
if(isset($_POST['submit']))
{
	$nbranches = addslashes(implode(',',$_POST['branches']));
foreach ($_POST AS $key => $value) {
 $_POST[$key] = addslashes($value);
}
extract($_POST);
$str_date = strtotime($date);

if(isset($_POST['act'])) {
$act = $_POST['act'];


$result = $con->query("UPDATE  `tracking` SET  `date` =  '$date',
`str_date` =  '$str_date',
`awb_no` =  '$awb_no',
`fwd_no` = '$fwd_no',
`customer_name` =  '$customer_name',
`destination` =  '$destination',
`dox` =  '$dox',
`vendor` =  '$vendor',
`weight` =  '$weight',

`delivery_date_time` =  '$delivery_date_time',
`received_name` =  '$received_name',
`payment` =  '$payment',

`delivery_status` =  '$delivery_status' WHERE `entry_id` = $act");
if($result)
{
 echo "<script>document.location.href='tracking.php?msg=update'</script>";
} 


} else {

 $result = $con->query("INSERT INTO `tracking` (`date`, `str_date`, `awb_no`, `customer_name`, `destination`, `dox`, `vendor`, `weight`, `delivery_status`, `delivery_date_time`, `received_name`, `payment`, `fwd_no`) VALUES ('$date', '$str_date', '$awb_no', '$customer_name', '$destination', '$dox', '$vendor', '$weight', '$delivery_status', '$delivery_date_time', '$received_name', '$payment', '$fwd_no')");
 if($result)
 {
 	
    echo "<script>document.location.href='tracking.php?msg=add'</script>";
 }

}
}
?>


<!-- validation init -->
		<script type="text/javascript">
			$(function()
			{
						
				$("#form").validate(
				{
					// Rules for form validation
					rules:
					{
						date:
						{
							required: true
						},
						awb_no:
						{
							required: true
						},
						fwd_no:
						{
							required: true
						},
						vendor:
						{
							required: true
						},
						delivery_status:
						{
							required: true
						}
					},
					
					// Messages for form validation
					messages:
					{
						
						name:
						{
							required: 'Please enter vendior name'
						}
					},					
					
					// Do not change code below
					errorPlacement: function(error, element)
					{
						error.appendTo(element.parent());
					}
				});
			});			
		</script>
		<!--/ validation init -->