<?php require_once "includes/header.php"; ?>  
    
<div class="main">

    <div class="container">


      <div class="row">
      	
      	<div class="col-md-12">
      		
      		<div class="widget stacked">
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
				<?php if($_GET['msg'] == 'delete') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Deleted Successfully..!
				</div>
				<?php } ?>	
      			<div class="widget-header">
					
					<h3>Manage Tracking</h3>
                    <a href="add-tracking.php"><button style="float:right; margin:2px;" class="btn btn-success ">+Add Tracking</button></a>
				</div> <!-- /widget-header -->
				
				<div class="widget-content">
				<form id="form" class="form-horizontal" method="get" action="">
<div class="col-lg-3">
<strong>Keyword</strong>
   <input  id="appendedInputButton" name="key" class="form-control" placeholder="Search By Keyword" type="text" value="<?php echo $_GET['key']; ?>">
   </div>
   <div class="col-lg-3">
<strong>Delivery Status</strong>
   <select name="delivery_status" class="form-control">
   	<option value="">All</option>
   	 <?php 
						 $dstatus = $con->query("select * from status order by status");
						 while($status = $dstatus->fetch(PDO::FETCH_OBJ)) {
						 ?>
						 <option value="<?php echo $status->status; ?>" <?php if($status->status == $_GET['delivery_status']) { ?> selected=selected <?php } ?>><?php echo $status->status; ?></option>
						 <?php } ?>
   </select>
   </div>
<div class="col-lg-3">
<strong>Payment</strong>
  <select name="payment" class="form-control">
   	<option value="">All</option>
   	<option value="Cash" <?php if($_GET['payment'] == 'Cash') { ?> selected=selected <?php } ?>>Cash</option>
   	<option value="Credit" <?php if($_GET['payment'] == 'Credit') { ?> selected=selected <?php } ?>>Credit</option>
   	</select>
   </div>
      


<div class="col-lg-3">

 <button class="btn btn-primary" style="margin-top:+20px;" type="submit">Search</button>
 
      </div> 
       
                                                         
                                                 
         </form>
         <br /><br /><br /><br />
                 <div class="table-responsive">
                 	<?php
$key = $_GET['key'];
$delivery_status = $_GET['delivery_status'];
$payment = $_GET['payment'];
                 	 if(!isset($_GET['page'])){
	$page = 1;
	} else {
	$page = $_GET['page'];
	}
	$limit=20;
	$limitvalue = ($page - 1) * $limit;
	$limitvalue1 = $limitvalue+10;
	$path = "tracking.php";
	$condition ="key=$key&delivery_status=$delivery_status&payment=$payment";
	$tab = "";
	

	if($key != '')
	{
	 $key_qry = "  (`customer_name` like '%$key%' or `awb_no` like '%$key%') and ";
	} else {
	 $key_qry = "";
	}

	if($delivery_status != '')
	{
	 $delivery_status_qry = "  delivery_status = '$delivery_status' and ";
	} else {
	 $delivery_status_qry = "";
	}

	if($payment != '')
	{
	 $payment_qry = "  payment = '$payment' and ";
	} else {
	 $payment_qry = "";
	}

	 $i = (($page-1)*20)+1; 
		  $sql5 = $con->query("select * from `tracking` where $key_qry $delivery_status_qry $payment_qry entry_id != 0");
		 
		  $tr = $sql5->rowCount();
		  if($tr > 0) {
	?>
					<table class="table table-bordered table-hover table-striped">
					        <thead>
					          <tr>
					            <th>S.No</th>
					            <th>Date</th>
					            <th>AWb No</th>
					            <th>Fwd No</th>
					            <th>Shipper Name</th>
					            <th>Destination</th>
					            <th>DOX/NDO</th>
					            <th>Vendor</th>
					            <th>Weight</th>
					           <th>Delivery Status</th>
					           <th>Payment</th>
					           <th>Delivery Date&Time</th>
					           <th>Received Name</th>
					            <th>Action</th>
					          </tr>
					        </thead>
					        <tbody>
					       	<?php
				$sql = $con->query("select * from `tracking` where $key_qry $delivery_status_qry $payment_qry entry_id != 0 order by  `entry_id` desc LIMIT $limitvalue, $limit");
		 
		  while($res = $sql->fetch(PDO::FETCH_OBJ)) {
				?>
					          <tr>
					            <td><?php echo $i; ?></td>
					            <td><?php echo stripslashes($res->date); ?></td>
					            <td><?php echo stripslashes($res->awb_no); ?></td>
					            <td><?php echo stripslashes($res->fwd_no); ?></td>
					            <td><?php echo stripslashes($res->customer_name); ?></td>
					            <td><?php echo stripslashes($res->destination); ?></td>
					            <td><?php echo stripslashes($res->dox); ?></td>
					            <td><?php echo stripslashes($res->vendor); ?></td>
					            <td><?php echo stripslashes($res->weight); ?></td>
					            <td><?php echo stripslashes($res->delivery_status); ?></td>
					           
					           <td><?php echo stripslashes($res->payment); ?></td>
					           <td><?php echo stripslashes($res->delivery_date_time); ?></td>
					           <td><?php echo stripslashes($res->received_name); ?></td>

					            <td><a href="add-tracking.php?id=<?php echo $res->entry_id; ?>"><button class="btn btn-success">Edit</button></a>
					<a href="javascript:msgbox(<?php echo $res->entry_id; ?>);"><button class="btn btn-success">Delete</button></a></td>
					          </tr>
					        <?php $i++; } ?>
					        </tbody>
					      </table>
                          
                          <ul class="pagination">
                          <?php echo paginate($page,$path,$tr,$limit,$condition,$tab); ?>
          </ul>
          <?php } ?>
					  </div>

				</div> <!-- /widget-content -->
					
			</div> <!-- /widget -->					
			
	    </div> <!-- /col-md-12 -->     	
      	
      	
      </div> <!-- /row -->




    </div> <!-- /container -->
    
</div> <!-- /main -->
    

<?php require_once "includes/footer.php"; ?>

<script language="javascript">
  function msgbox(id)
  {
    if(confirm("Are you sure want to delete ?")) {
	  document.location.href = 'tracking.php?did='+id;
	}
  }
  </script>
<?php
 if(isset($_GET['did'])) {
  $did = $_GET['did'];
  $result = $con->query("delete from `tracking` where `entry_id` = $did");
  
			if($result)
			{
			  echo "<script>document.location.href='tracking.php?msg=delete'</script>";
			}
 }
?>