<?php
@session_start();
@header('Content-Type: application/vnd.ms-excel; charset=iso-8859-1');
@header("Content-Disposition: attachment; filename=\"EmployeeReport.xls\"");
$qry = $_SESSION['qry77'];
 ?>
<?php
include('../connection.php');


  $companyname=$_POST['cmpname'];
  $custoname=$_POST['cusname'];
   $address=$_POST['addre'];
   $amount=$_POST['gndtot'];


?>
<style type="text/css">
<!--
.style5 {font-size: 18px}
.style6 {
	font-size: 24px;
	font-weight: bold;
}
-->
</style>
<script type="text/javascript" language="javascript">
       function CallPrint()
       {         
	  // alert("very bad");                                                                           
         var answer = confirm("Do You Want to Print The Case?");
         if (answer)
         {                                                                          
                 var prtContent = document.getElementById('ram');                                                                          
                 var WinPrint = window.open('','','left=0,top=0,width=900,height=700,toolbar=0,scrollbars=0,status=0');
                 WinPrint.document.write(prtContent.innerHTML);                                                                          
                 WinPrint.document.close();                                                                          
                 WinPrint.focus();                                                                          
                 WinPrint.print();                                                                          
         }
         }
</script>
<?php	
	 
	 //$qry="select sh.*,con.* from t_ship_details AS sh LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination where f_company='$idd' and f_paytype='$typ' and f_inno='$in'";
	 $qr=mysql_query($qry);
	 
	 $rw=mysql_num_rows($qr);			
				
	 ?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<table width="1055" border="1" align="center" cellpadding="0" cellspacing="0" bordercolor="#000000">
<tr><td width="1053"><table align="left" width="100%" cellpadding="0" cellspacing="0" id="ram">
<tr>
  <td align="left" valign="middle">  
	  <table align="center" width="1043" cellpadding="0" cellspacing="0">
      	<tr>   	      
   	      <td colspan="7" align="center" valign="middle"><img src="images/new_ico/logo_1.jpg" width="202" height="65" style="padding:5px 0 0 5px;" /><br/>
<span class="formtxt">            1A/1,IST FLOOR,RAM MANSION<br />
   	          363,PANTHEON ROAD<br />
   	          NEAR CO OPTEX<br />
   	          EGMORE CHENNAI-600008<br />
   	          PH:43508196/45508124<br />
</span></td>   	      
        </tr>
   	    <tr>
   	      <td colspan="7" align="center" valign="middle" class="style6"><hr/></td>
 	      </tr>
   	    <tr>   	      
   	      <td colspan="7" align="center" valign="middle" class="style6">Invoice Details</td>   	      
        </tr>
        <tr>
          <td>&nbsp;</td>
          <td>&nbsp;</td></tr>
   	    <tr>
   	      <td width="34">&nbsp;</td>
        	<td width="133" height="30"><span class="style5">Company Name</span></td>
       	  <td width="358"><?php echo $companyname; ?></td>
   	      <td width="109">&nbsp;</td>
       	    <td width="101" align="left" valign="middle"><span class="style5">Invoice No</span></td>
   	      <td width="154"><?php echo $in; ?></td>
   	      <td width="152">&nbsp;</td>
   	    </tr>
   	    <tr>
   	      <td>&nbsp;</td>
   	      
   	      <td height="30"><span class="style5">Address</span></td>
   	      <td><?php echo $address;?></td>
          <td>&nbsp;</td>
          <td align="left" valign="middle"><span class="style5">Date</span></td>
          <td><?php echo date('d-m-Y'); ?></td>
          <td>&nbsp;</td>
   	    </tr>
   	    <tr>
   	      <td>&nbsp;</td>   	     
   	      <td height="30">&nbsp;</td>
   	      <td colspan="5">&nbsp;</td>         
   	    </tr>   	     	   
        </table>        </td>
</tr>
<tr>
  <td align="left" valign="middle">
  <table align="center" width="100%" cellspacing="1" cellpadding="1" border="1">    
        <tr bgcolor="#CCCCCC">
          <td width="4%" height="30" align="left" valign="middle"><span class="style5">S.No</span></td>
          <td width="11%" height="30" align="left" valign="middle"><span class="style5">Booking Date</span></td>
          <td width="11%" align="left" valign="middle"><span class="style5">Awb</span></td>
          <td width="8%" align="left" valign="middle"><span class="style5">Weight</span></td>
          <td width="9%" align="left" valign="middle"><span class="style5">Origin</span></td>
          <td width="12%" align="left" valign="middle"><span class="style5">Destination</span></td>
          <td width="15%" align="left" valign="middle" class="style5">Amount</td>
          <td width="15%" align="left" valign="middle" class="style5">Fuel Charge</td>
          <td width="15%" align="left" valign="middle"><span class="style5">Amount</span></td>
        </tr>
        <!--<tr><td colspan="7"><hr /></td></tr>-->
    <?php   $m=0;$du2=0;$ot2=0;$dis2=0;$ttot2=0;$gtot2=0;$ftot2=0;
	 $adrws=isset($_POST['norws'])?$_POST['norws']:'';	
	
			for($y=1;$y<=$adrws;$y++)
			{
			$totamtvalue=$_POST['tot_'.$y];
			while($res1=mysql_fetch_array($qr)){ $m++;
			$bdat=$res1['f_booking_date'];
			$awb=$res1['f_awb_no'];
			$dest=$res1['f_destination'];
			$chweit=$res1['f_charged_weight'];								
			$tamo=$res1['f_total'];
			$ori=$res1['f_origin'];
			$fc=$res1['f_fuelcharge'];
			$inv=$res1['f_invno'];
			$ra=$res1['f_rateby'];
			$cha=$res1['f_charge'];	
			$duty2=$res1['f_duty'];
			$other2=$res1['f_other_charges'];
			$disc2=$res1['f_discount'];
			
			$ttot2=$cha+($cha*$fc/100);		
			
			$du2=$du2+$duty2;
			$ot2=$ot2+$other2;
			$dis2=$dis2+$disc2;
			$gtot2=$gtot2+$ttot2;
			$ftot2=$gtot2+$ot2+$du2-$dis2;  
	  ?>
    <tr>
      <td height="15"><?php echo $m;?></td>
      <td height="30"><?php echo $bdat;?></td>
      <td><?php echo $awb;?></td>
      <td><?php echo $chweit;?></td>
      <td><?php echo $ori;?></td>
      <?php
												       if($ra=="Zone")
													   {
													      
													       $sel = "select * from t_zone_country where f_conid='$dest'";
														   $fet = mysql_query($sel);
														   $fetc = mysql_fetch_array($fet);
														   $sr=$fetc['f_zocountry'];
												              
												     }
                                                       elseif($ra=="Special")
													   {
													      
													       $sel1 = "select * from t_country where f_counid='$dest'";
														   $fet1 = mysql_query($sel1);
														   $fetc1 = mysql_fetch_array($fet1); 
														   $sr=$fetc1['f_country']; 
														  } 
														  ?>
      <td><?php echo $sr;?></td>
      <td><?php echo $cha;?></td>
      <td><?php echo $fc;?></td>
      <td><?php echo $ttot2;?></td>
      
   <!-- </tr><tr><td colspan="7"><hr /></td></tr>-->
    <?php  } }
	?> 
     <?php 
	  		$selecttax="select * from t_tax_details";
			$taxqry = mysql_query($selecttax);
			$taxfetch = mysql_fetch_array($taxqry);
			$sertax=$taxfetch['f_percent'];
			
			$servicetax=($ftot2*($sertax/100));
			$gt=$servicetax+$ftot2;
	  ?>   
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="8" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td height="30" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Total</td>
    	  <td width="15%" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $gtot2;?></td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td height="30" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Duty</td>
    	  <td width="15%" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $du2;?></td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td height="30" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Other Charge</td>
    	  <td width="15%" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $ot2;?></td>
  	  </tr>
    	<tr>
    	  <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td height="30" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Discount</td>
    	  <td width="15%" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $dis2;?></td>
  	  </tr>
    	<tr>        
       <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;</td>
    	  <td height="30" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Grand Total</td>
    	  <td width="15%" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $ftot2;?></td>     
      </tr> 
      <tr>        
        <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;&nbsp;&nbsp;</td>
         <td width="15%" align="left" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Service Tax</td>
         <td width="15%" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $sertax;?>%</td>        
      </tr>
        
      <tr>        
        <td height="30" colspan="7" align="right" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">&nbsp;&nbsp;</td>
        <td height="30" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Total&nbsp;&nbsp;</td>
         <?php

// include class
include("Numbers/Words.php");

// create object
$nw = new Numbers_Words();

// convert to string


?>
        <td width="15%" align="left" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;"><?php echo $gt; ?></td>        
      </tr>
      <tr>
        <td height="30" colspan="9" align="center" valign="middle" class="style5"><?php echo $nw->toWords($gt);?></td>
        </tr>
      <tr> 
    	 <td height="30" colspan="5" align="right" valign="middle">&nbsp;</td>       
        <td height="30" colspan="4" align="center" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">FOR UNIVERSAL WORLDWIDE EXPRESS</td>
      </tr>
      <tr>        
        <td align="right" valign="middle" colspan="5">&nbsp;</td>
        <td height="40" colspan="4">&nbsp;</td>        

      </tr> 
      <tr>        
        <td align="right" valign="middle" colspan="5">&nbsp;</td>
        <td height="30" colspan="4" align="center" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Authorized Signature</td>        
      </tr>
    </table>  </td>
</tr>
  </table></td></tr>
   
  <tr>             
    <td height="50" colspan="5" align="center" valign="middle">If in discrepancy in bill please intimate us with in two days from recipt of bill after no claim will be accepted.</td>
  </tr>
</table>
<input type="submit" name="print" id="print" value="Print" onclick="CallPrint();" />
<input type="submit" name="back" id="back" value="Back" onclick="javascript: history.go(-1)" />
<a href="invoice_excel1.php"><input type="submit" name="ec" id="ec" value="Excel" /></a>
